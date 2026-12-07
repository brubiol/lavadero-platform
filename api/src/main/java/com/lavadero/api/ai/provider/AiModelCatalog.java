package com.lavadero.api.ai.provider;

import java.util.List;
import org.springframework.stereotype.Component;

/**
 * Which providers and models the owner may pick. The allowed lists come from
 * config so a new model is an env change, not a deploy; a provider counts as
 * configured only when its API key is present.
 */
@Component
public class AiModelCatalog {
    private final AiProperties properties;

    public AiModelCatalog(AiProperties properties) {
        this.properties = properties;
    }

    public List<ProviderOption> providers() {
        return List.of(
                new ProviderOption(AiModelSelection.OPENAI, "OpenAI (ChatGPT)",
                        isConfigured(AiModelSelection.OPENAI), clean(properties.getOpenaiModels())),
                new ProviderOption(AiModelSelection.ANTHROPIC, "Anthropic (Claude)",
                        isConfigured(AiModelSelection.ANTHROPIC), clean(properties.getAnthropic().getModels())));
    }

    public boolean isConfigured(String provider) {
        if (!properties.isEnabled()) {
            return false;
        }
        return switch (provider == null ? "" : provider) {
            case AiModelSelection.OPENAI -> hasText(properties.getApiKey());
            case AiModelSelection.ANTHROPIC -> hasText(properties.getAnthropic().getApiKey());
            default -> false;
        };
    }

    public boolean isAllowed(String provider, String model) {
        return providers().stream()
                .anyMatch(p -> p.id().equals(provider) && p.models().contains(model));
    }

    /** Default when the owner hasn't saved a choice: the env-pinned provider, else Claude if only its key is set. */
    public AiModelSelection envDefault() {
        if (!properties.isEnabled()) {
            return AiModelSelection.LOCAL_FALLBACK;
        }
        String provider = properties.getProvider() == null ? "" : properties.getProvider().trim();
        if (provider.equalsIgnoreCase("openai-compatible") || provider.equalsIgnoreCase("http")
                || provider.equalsIgnoreCase(AiModelSelection.OPENAI)) {
            return new AiModelSelection(AiModelSelection.OPENAI, properties.getModel());
        }
        if (provider.equalsIgnoreCase(AiModelSelection.ANTHROPIC) || isConfigured(AiModelSelection.ANTHROPIC)) {
            return new AiModelSelection(AiModelSelection.ANTHROPIC, properties.getAnthropic().getModel());
        }
        return AiModelSelection.LOCAL_FALLBACK;
    }

    private static List<String> clean(List<String> models) {
        return models == null ? List.of() : models.stream().map(String::trim).filter(m -> !m.isEmpty()).distinct().toList();
    }

    private static boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    public record ProviderOption(String id, String label, boolean configured, List<String> models) {
    }
}
