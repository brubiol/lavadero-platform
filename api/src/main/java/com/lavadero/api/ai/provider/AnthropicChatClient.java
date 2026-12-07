package com.lavadero.api.ai.provider;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonValue;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.models.beta.messages.BetaContentBlockParam;
import com.anthropic.models.beta.messages.BetaMessage;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.BetaTextBlock;
import com.anthropic.models.beta.messages.BetaTool;
import com.anthropic.models.beta.messages.BetaToolResultBlockParam;
import com.anthropic.models.beta.messages.BetaToolUseBlock;
import com.anthropic.models.beta.messages.MessageCreateParams;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lavadero.api.ai.provider.AiProvider.ToolCallTrace;
import com.lavadero.api.ai.tools.AiTool;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Claude via the official Anthropic SDK (Messages API). Throws
 * {@link AiProviderException} on any failure; {@link ConfiguredAiProvider} owns
 * the deterministic fallback and the degraded-status bookkeeping.
 */
@Component
public class AnthropicChatClient {
    private static final Logger log = LoggerFactory.getLogger(AnthropicChatClient.class);

    private static final long MAX_TOKENS = 16_000L;
    private static final String SERVER_FALLBACK_BETA = "server-side-fallback-2026-07-01";
    // Models that accept fallbacks:"default"; a refusal is retried server-side on a sibling model.
    private static final Set<String> SERVER_FALLBACK_MODELS = Set.of("claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2");

    private final AiProperties properties;
    private final ObjectMapper objectMapper;
    private volatile AnthropicClient client;

    public AnthropicChatClient(AiProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    public String complete(AiRequest request, String model) {
        MessageCreateParams params = baseParams(request, model).addUserMessage(request.userPrompt()).build();
        return finalText(send(params));
    }

    /**
     * Manual tool loop: replay each assistant turn verbatim (thinking blocks
     * included) and answer every tool_use in one user message of tool_results.
     */
    public String completeWithTools(AiRequest request, String model, List<AiTool> tools, int maxIterations,
            List<ToolCallTrace> trace) {
        Map<String, AiTool> byName = tools.stream()
                .collect(Collectors.toMap(AiTool::name, Function.identity(), (a, b) -> a, LinkedHashMap::new));
        MessageCreateParams.Builder params = baseParams(request, model).addUserMessage(request.userPrompt());
        tools.forEach(t -> params.addTool(toBetaTool(t)));

        for (int iter = 0; iter < Math.max(1, maxIterations); iter++) {
            BetaMessage response = send(params.build());
            List<BetaToolUseBlock> calls = response.content().stream()
                    .flatMap(b -> b.toolUse().stream())
                    .toList();
            if (calls.isEmpty()) {
                return finalText(response);
            }
            params.addMessage(response);
            List<BetaContentBlockParam> results = new ArrayList<>();
            for (BetaToolUseBlock call : calls) {
                JsonNode args = objectMapper.valueToTree(call._input().convert(Map.class));
                AiTool tool = byName.get(call.name());
                JsonNode result = tool == null
                        ? objectMapper.createObjectNode().put("error", "Unknown tool: " + call.name())
                        : safeExecute(tool, args);
                trace.add(new ToolCallTrace(call.name(), args, result));
                results.add(BetaContentBlockParam.ofToolResult(BetaToolResultBlockParam.builder()
                        .toolUseId(call.id())
                        .content(result.toString())
                        .isError(result.has("error"))
                        .build()));
            }
            params.addUserMessageOfContentBlockParams(results);
        }
        throw new AiProviderException("max-iterations", "Tool loop exceeded maxIterations=" + maxIterations);
    }

    private MessageCreateParams.Builder baseParams(AiRequest request, String model) {
        MessageCreateParams.Builder builder = MessageCreateParams.builder()
                .model(model)
                .maxTokens(MAX_TOKENS)
                .system(request.systemPrompt());
        if (SERVER_FALLBACK_MODELS.contains(model)) {
            builder.addBeta(SERVER_FALLBACK_BETA).fallbacksDefault();
        }
        return builder;
    }

    private BetaMessage send(MessageCreateParams params) {
        try {
            BetaMessage response = client().beta().messages().create(params);
            if (response.stopReason().filter(BetaStopReason.REFUSAL::equals).isPresent()) {
                throw new AiProviderException("refusal", "Model declined the request");
            }
            return response;
        } catch (AiProviderException ex) {
            throw ex;
        } catch (AnthropicServiceException ex) {
            throw new AiProviderException("http-" + ex.statusCode(), ex.getMessage(), ex);
        } catch (RuntimeException ex) {
            throw new AiProviderException(ex.getClass().getSimpleName(), ex.getMessage(), ex);
        }
    }

    private String finalText(BetaMessage response) {
        String text = response.content().stream()
                .flatMap(b -> b.text().stream())
                .map(BetaTextBlock::text)
                .collect(Collectors.joining("\n"))
                .trim();
        if (text.isEmpty()) {
            throw new AiProviderException("empty-response", "Model returned no text content");
        }
        return text;
    }

    private BetaTool toBetaTool(AiTool tool) {
        JsonNode schema = tool.parametersSchema();
        Map<String, JsonValue> props = new LinkedHashMap<>();
        schema.path("properties").fields().forEachRemaining(e ->
                props.put(e.getKey(), JsonValue.from(objectMapper.convertValue(e.getValue(), Object.class))));
        List<String> required = new ArrayList<>();
        schema.path("required").forEach(r -> required.add(r.asText()));
        return BetaTool.builder()
                .name(tool.name())
                .description(tool.description())
                .inputSchema(BetaTool.InputSchema.builder()
                        .properties(BetaTool.InputSchema.Properties.builder().putAllAdditionalProperties(props).build())
                        .required(required)
                        .build())
                .build();
    }

    private JsonNode safeExecute(AiTool tool, JsonNode args) {
        try {
            JsonNode out = tool.execute(args);
            return out == null ? objectMapper.createObjectNode().put("error", "Tool returned null") : out;
        } catch (Exception ex) {
            log.warn("AI tool '{}' threw {}: {}", tool.name(), ex.getClass().getSimpleName(), ex.getMessage());
            return objectMapper.createObjectNode().put("error", ex.getClass().getSimpleName() + ": " + ex.getMessage());
        }
    }

    private AnthropicClient client() {
        AnthropicClient local = client;
        if (local == null) {
            synchronized (this) {
                local = client;
                if (local == null) {
                    AiProperties.Anthropic cfg = properties.getAnthropic();
                    AnthropicOkHttpClient.Builder builder = AnthropicOkHttpClient.builder()
                            .apiKey(cfg.getApiKey())
                            .timeout(Duration.ofSeconds(Math.max(1, cfg.getTimeoutSeconds())))
                            .maxRetries(1);
                    if (cfg.getBaseUrl() != null && !cfg.getBaseUrl().isBlank()) {
                        builder.baseUrl(cfg.getBaseUrl().trim());
                    }
                    local = builder.build();
                    client = local;
                }
            }
        }
        return local;
    }
}
