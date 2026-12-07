package com.lavadero.api.ai.settings.service;

import com.lavadero.api.ai.provider.AiModelCatalog;
import com.lavadero.api.ai.provider.AiModelSelection;
import com.lavadero.api.ai.settings.domain.AiModelSetting;
import com.lavadero.api.ai.settings.repository.AiModelSettingRepository;
import com.lavadero.api.ai.settings.web.AiSettingsDtos.AiModelsResponse;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AiSettingsService {
    private static final long TENANT_ID = 1L;

    private final AiModelSettingRepository settings;
    private final AiModelCatalog catalog;

    public AiSettingsService(AiModelSettingRepository settings, AiModelCatalog catalog) {
        this.settings = settings;
        this.catalog = catalog;
    }

    /**
     * The saved owner choice, unless its provider lost its key or the model left
     * the allowed list; then the env default, so a stale row never breaks AI.
     */
    @Transactional(readOnly = true)
    public AiModelSelection effectiveDefault() {
        return settings.findByTenantId(TENANT_ID)
                .map(s -> new AiModelSelection(s.getProvider(), s.getModel()))
                .filter(s -> catalog.isAllowed(s.provider(), s.model()) && catalog.isConfigured(s.provider()))
                .orElseGet(catalog::envDefault);
    }

    @Transactional(readOnly = true)
    public AiModelsResponse models() {
        return new AiModelsResponse(effectiveDefault(), catalog.providers());
    }

    @Transactional
    public AiModelsResponse update(String provider, String model, String username) {
        AiModelSelection selection = validated(provider, model);
        settings.findByTenantId(TENANT_ID).ifPresentOrElse(
                s -> s.change(selection.provider(), selection.model(), username),
                () -> settings.save(new AiModelSetting(selection.provider(), selection.model(), username)));
        return models();
    }

    /** Per-request override from the chat; null when the client didn't pick one. */
    public AiModelSelection override(String provider, String model) {
        if (provider == null || provider.isBlank()) {
            return null;
        }
        return validated(provider, model);
    }

    private AiModelSelection validated(String provider, String model) {
        if (!catalog.isAllowed(provider, model)) {
            throw new IllegalArgumentException("Unsupported AI provider/model: " + provider + "/" + model);
        }
        if (!catalog.isConfigured(provider)) {
            throw new IllegalArgumentException("AI provider has no API key configured: " + provider);
        }
        return new AiModelSelection(provider, model);
    }
}
