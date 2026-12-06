package com.lavadero.api.ai.provider;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.lavadero.api.ai.settings.service.AiSettingsService;
import com.lavadero.api.ai.tools.AiTool;
import jakarta.annotation.PostConstruct;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

/**
 * Routes each AI call to the selected provider: the request's override, else the
 * owner's saved default, else the env config. OpenAI-compatible calls are made
 * here over HTTP; Claude calls go through {@link AnthropicChatClient}. Falls back
 * to the deterministic local provider on any failure, logging the cause and
 * recording a snapshot so {@link #status()} can surface "AI degraded".
 */
@Primary
@Component
public class ConfiguredAiProvider implements AiProvider {
    private static final Logger log = LoggerFactory.getLogger(ConfiguredAiProvider.class);
    private static final String DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";

    private final AiProperties properties;
    private final DeterministicAiProvider fallback;
    private final ObjectMapper objectMapper;
    private final AiSettingsService settings;
    private final AnthropicChatClient anthropic;

    /** Snapshot of the most recent provider state; updated atomically per call. */
    private final AtomicReference<ProviderStatus> lastStatus = new AtomicReference<>(ProviderStatus.unknown());

    public ConfiguredAiProvider(AiProperties properties, DeterministicAiProvider fallback, ObjectMapper objectMapper,
            AiSettingsService settings, AnthropicChatClient anthropic) {
        this.properties = properties;
        this.fallback = fallback;
        this.objectMapper = objectMapper;
        this.settings = settings;
        this.anthropic = anthropic;
    }

    @PostConstruct
    void logResolvedConfig() {
        String model = properties.getModel();
        boolean httpProvider = isHttpProvider();
        boolean hasKey = properties.getApiKey() != null && !properties.getApiKey().isBlank();
        log.info("AI provider resolved: enabled={}, provider={}, model={}, hasApiKey={}, hasAnthropicKey={}",
                properties.isEnabled(), properties.getProvider(), model, hasKey,
                hasText(properties.getAnthropic().getApiKey()));
        if (properties.isEnabled() && httpProvider && !hasKey) {
            log.warn("AI is enabled with provider={} but LAVADERO_AI_API_KEY is blank — every call will fall back to the deterministic-local provider.",
                    properties.getProvider());
        }
        if (httpProvider && model != null && model.toLowerCase().contains("mini")) {
            log.warn("AI model is a *-mini variant ({}) — owner-facing analysis quality will degrade. Set LAVADERO_AI_MODEL to a full-size model.", model);
        }
    }

    @Override
    public String complete(AiRequest request) {
        AiModelSelection selection = resolve(request);
        if (!usable(selection)) {
            return fallback.complete(request);
        }
        if (AiModelSelection.ANTHROPIC.equals(selection.provider())) {
            try {
                String text = anthropic.complete(request, selection.model());
                recordHealthy(selection);
                return text;
            } catch (AiProviderException ex) {
                logAnthropicFailure(selection, request, ex);
                recordDegraded(selection, ex.reasonCode(), ex.getMessage());
                return fallback.complete(request);
            }
        }
        return openAiComplete(request, selection);
    }

    private String openAiComplete(AiRequest request, AiModelSelection selection) {
        String model = selection.model();
        try {
            String body = objectMapper.writeValueAsString(Map.of(
                    "model", model,
                    "temperature", 0.2,
                    "messages", List.of(
                            Map.of("role", "system", "content", request.systemPrompt()),
                            Map.of("role", "user", "content", request.userPrompt()))));
            HttpRequest.Builder builder = HttpRequest.newBuilder(endpoint())
                    .timeout(Duration.ofSeconds(Math.max(1, properties.getTimeoutSeconds())))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + properties.getApiKey())
                    .POST(HttpRequest.BodyPublishers.ofString(body));
            HttpResponse<String> response = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(Math.max(1, properties.getTimeoutSeconds())))
                    .build()
                    .send(builder.build(), HttpResponse.BodyHandlers.ofString());

            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                String snippet = truncate(response.body(), 400);
                log.warn("AI provider HTTP {} from {} (model={}, feature={}): {}",
                        response.statusCode(), selection.provider(), model,
                        request.featureType(), snippet);
                recordDegraded(selection, "http-" + response.statusCode(), snippet);
                return fallback.complete(request);
            }

            JsonNode root = objectMapper.readTree(response.body());
            String content = root.path("choices").path(0).path("message").path("content").asText("");
            if (content.isBlank()) {
                log.warn("AI provider returned empty content (model={}, feature={}, body={})",
                        model, request.featureType(), truncate(response.body(), 200));
                recordDegraded(selection, "empty-response", "Provider returned no message content");
                return fallback.complete(request);
            }

            recordHealthy(selection);
            return content;
        } catch (Exception ex) {
            log.warn("AI provider call failed (model={}, feature={}): {} {}",
                    model, request.featureType(), ex.getClass().getSimpleName(), ex.getMessage());
            recordDegraded(selection, ex.getClass().getSimpleName(), ex.getMessage() == null ? "(no message)" : ex.getMessage());
            return fallback.complete(request);
        }
    }

    /**
     * Tool-aware chat. The model decides which tools to call; we execute them
     * and feed the results back until the model emits a final text answer (or
     * we hit {@code maxIterations}). Falls back to the deterministic provider
     * on any upstream failure with the same logging + status semantics as
     * {@link #complete(AiRequest)}.
     */
    @Override
    public ToolAwareCompletion completeWithTools(AiRequest request, List<AiTool> tools, int maxIterations) {
        AiModelSelection selection = resolve(request);
        if (!usable(selection)) {
            return new ToolAwareCompletion(fallback.complete(request), List.of(), fallback.name());
        }
        if (tools == null || tools.isEmpty()) {
            return new ToolAwareCompletion(complete(request), List.of());
        }
        if (AiModelSelection.ANTHROPIC.equals(selection.provider())) {
            List<ToolCallTrace> trace = new ArrayList<>();
            try {
                String text = anthropic.completeWithTools(request, selection.model(), tools, maxIterations, trace);
                recordHealthy(selection);
                return new ToolAwareCompletion(text, trace, selection.label());
            } catch (AiProviderException ex) {
                logAnthropicFailure(selection, request, ex);
                recordDegraded(selection, ex.reasonCode(), ex.getMessage());
                return new ToolAwareCompletion(fallback.complete(request), trace, fallback.name());
            }
        }
        return openAiCompleteWithTools(request, selection, tools, maxIterations);
    }

    private ToolAwareCompletion openAiCompleteWithTools(AiRequest request, AiModelSelection selection,
            List<AiTool> tools, int maxIterations) {
        String model = selection.model();

        Map<String, AiTool> byName = new LinkedHashMap<>();
        for (AiTool t : tools) byName.put(t.name(), t);

        ArrayNode messages = objectMapper.createArrayNode();
        messages.add(objectMapper.createObjectNode().put("role", "system").put("content", request.systemPrompt()));
        messages.add(objectMapper.createObjectNode().put("role", "user").put("content", request.userPrompt()));

        List<ToolCallTrace> trace = new ArrayList<>();

        try {
            for (int iter = 0; iter < Math.max(1, maxIterations); iter++) {
                ObjectNode body = objectMapper.createObjectNode()
                        .put("model", model)
                        .put("temperature", 0.2);
                body.set("messages", messages);
                body.set("tools", buildToolsArray(tools));
                body.put("tool_choice", "auto");

                HttpResponse<String> response = postJson(body);
                if (response.statusCode() < 200 || response.statusCode() >= 300) {
                    String snippet = truncate(response.body(), 400);
                    log.warn("AI tool-call HTTP {} (model={}, iter={}): {}",
                            response.statusCode(), model, iter, snippet);
                    recordDegraded(selection, "http-" + response.statusCode(), snippet);
                    return new ToolAwareCompletion(fallback.complete(request), trace, fallback.name());
                }

                JsonNode root = objectMapper.readTree(response.body());
                JsonNode message = root.path("choices").path(0).path("message");
                JsonNode toolCalls = message.path("tool_calls");

                if (toolCalls.isArray() && toolCalls.size() > 0) {
                    // Append the assistant turn verbatim (incl. tool_calls) — required so the
                    // follow-up tool-result messages link back to it via tool_call_id.
                    messages.add(message);
                    for (JsonNode call : toolCalls) {
                        String callId = call.path("id").asText();
                        String fnName = call.path("function").path("name").asText();
                        String argsRaw = call.path("function").path("arguments").asText("{}");
                        JsonNode argsJson;
                        try {
                            argsJson = objectMapper.readTree(argsRaw);
                        } catch (Exception parseEx) {
                            argsJson = objectMapper.createObjectNode().put("error", "Invalid JSON args: " + argsRaw);
                        }
                        AiTool tool = byName.get(fnName);
                        JsonNode result = tool == null
                                ? objectMapper.createObjectNode().put("error", "Unknown tool: " + fnName)
                                : safeExecute(tool, argsJson);
                        trace.add(new ToolCallTrace(fnName, argsJson, result));
                        messages.add(objectMapper.createObjectNode()
                                .put("role", "tool")
                                .put("tool_call_id", callId)
                                .put("name", fnName)
                                .put("content", result.toString()));
                    }
                    // Loop and let the model react to the tool results.
                    continue;
                }

                String content = message.path("content").asText("");
                if (content.isBlank()) {
                    log.warn("AI tool-call returned empty content after {} iterations (model={})",
                            iter, model);
                    recordDegraded(selection, "empty-response", "Model returned no content after tool calls");
                    return new ToolAwareCompletion(fallback.complete(request), trace, fallback.name());
                }
                recordHealthy(selection);
                return new ToolAwareCompletion(content, trace, selection.label());
            }
            log.warn("AI tool-call hit maxIterations={} without final text (model={})",
                    maxIterations, model);
            recordDegraded(selection, "max-iterations", "Tool loop exceeded maxIterations=" + maxIterations);
            return new ToolAwareCompletion(fallback.complete(request), trace, fallback.name());
        } catch (Exception ex) {
            log.warn("AI tool-call failed (model={}): {} {}",
                    model, ex.getClass().getSimpleName(), ex.getMessage());
            recordDegraded(selection, ex.getClass().getSimpleName(), ex.getMessage() == null ? "(no message)" : ex.getMessage());
            return new ToolAwareCompletion(fallback.complete(request), trace, fallback.name());
        }
    }

    private ArrayNode buildToolsArray(List<AiTool> tools) {
        ArrayNode arr = objectMapper.createArrayNode();
        for (AiTool t : tools) {
            ObjectNode fn = objectMapper.createObjectNode()
                    .put("name", t.name())
                    .put("description", t.description());
            fn.set("parameters", t.parametersSchema());
            ObjectNode wrapper = objectMapper.createObjectNode().put("type", "function");
            wrapper.set("function", fn);
            arr.add(wrapper);
        }
        return arr;
    }

    /** Tool execution is best-effort: any exception becomes a JSON error so the model can react instead of the loop dying. */
    private JsonNode safeExecute(AiTool tool, JsonNode args) {
        try {
            JsonNode out = tool.execute(args);
            return out == null ? objectMapper.createObjectNode().put("error", "Tool returned null") : out;
        } catch (Exception ex) {
            log.warn("AI tool '{}' threw {}: {}", tool.name(), ex.getClass().getSimpleName(), ex.getMessage());
            return objectMapper.createObjectNode()
                    .put("error", ex.getClass().getSimpleName() + ": " + ex.getMessage());
        }
    }

    private HttpResponse<String> postJson(ObjectNode body) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(endpoint())
                .timeout(Duration.ofSeconds(Math.max(1, properties.getTimeoutSeconds())))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + properties.getApiKey())
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)));
        return HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(Math.max(1, properties.getTimeoutSeconds())))
                .build()
                .send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Override
    public String name() {
        AiModelSelection selection = settings.effectiveDefault();
        return AiModelSelection.LOCAL.equals(selection.provider()) ? fallback.name() : selection.label();
    }

    /** Read-only snapshot for the /status endpoint. */
    public ProviderStatus status() {
        return lastStatus.get();
    }

    private AiModelSelection resolve(AiRequest request) {
        return request.selection() != null ? request.selection() : settings.effectiveDefault();
    }

    /** False when the call must go straight to the fallback; records why. */
    private boolean usable(AiModelSelection selection) {
        if (!properties.isEnabled()) {
            recordDegraded(selection, "disabled", "lavadero.ai.enabled=false");
            return false;
        }
        String provider = selection.provider();
        if (!AiModelSelection.OPENAI.equals(provider) && !AiModelSelection.ANTHROPIC.equals(provider)) {
            recordDegraded(selection, "misconfigured", "Unsupported provider: " + properties.getProvider());
            return false;
        }
        String key = AiModelSelection.ANTHROPIC.equals(provider) ? properties.getAnthropic().getApiKey() : properties.getApiKey();
        if (!hasText(key)) {
            recordDegraded(selection, "no-api-key", AiModelSelection.ANTHROPIC.equals(provider)
                    ? "LAVADERO_AI_ANTHROPIC_API_KEY is not set"
                    : "LAVADERO_AI_API_KEY is not set");
            return false;
        }
        return true;
    }

    private void logAnthropicFailure(AiModelSelection selection, AiRequest request, AiProviderException ex) {
        log.warn("Anthropic call failed (model={}, feature={}): {} {}",
                selection.model(), request.featureType(), ex.reasonCode(), truncate(ex.getMessage(), 400));
    }

    private void recordHealthy(AiModelSelection selection) {
        lastStatus.set(new ProviderStatus(
                false,
                selection.label(),
                Instant.now(),
                null, null, null));
    }

    private void recordDegraded(AiModelSelection selection, String reasonCode, String detail) {
        ProviderStatus prev = lastStatus.get();
        Instant lastHealthy = prev != null && !prev.degraded() ? prev.lastCheckAt() : (prev != null ? prev.lastHealthyAt() : null);
        lastStatus.set(new ProviderStatus(
                true,
                selection.label(),
                Instant.now(),
                lastHealthy,
                reasonCode,
                truncate(detail, 500)));
    }

    private boolean isHttpProvider() {
        String provider = properties.getProvider() == null ? "" : properties.getProvider().trim();
        return provider.equalsIgnoreCase("openai-compatible") || provider.equalsIgnoreCase("http");
    }

    private URI endpoint() {
        String base = properties.getBaseUrl() == null ? "" : properties.getBaseUrl().trim();
        if (base.isBlank()) {
            base = DEFAULT_OPENAI_BASE_URL;
        }
        String normalized = base.endsWith("/") ? base.substring(0, base.length() - 1) : base;
        if (normalized.endsWith("/chat/completions")) {
            return URI.create(normalized);
        }
        return URI.create(normalized + "/chat/completions");
    }

    private static boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    private static String truncate(String s, int max) {
        if (s == null) return null;
        String trimmed = s.replaceAll("\\s+", " ").trim();
        return trimmed.length() <= max ? trimmed : trimmed.substring(0, max) + "…";
    }

    /**
     * Snapshot of the provider's most recent outcome.
     * Used by the /api/v1/ai/status endpoint and the UI's degraded banner.
     */
    public record ProviderStatus(
            boolean degraded,
            String providerLabel,
            Instant lastCheckAt,
            Instant lastHealthyAt,
            String reasonCode,
            String detail) {
        static ProviderStatus unknown() {
            return new ProviderStatus(false, "unknown", null, null, null, null);
        }
    }
}
