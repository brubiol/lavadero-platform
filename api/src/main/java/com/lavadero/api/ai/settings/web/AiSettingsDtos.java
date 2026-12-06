package com.lavadero.api.ai.settings.web;

import com.lavadero.api.ai.provider.AiModelCatalog.ProviderOption;
import com.lavadero.api.ai.provider.AiModelSelection;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;

public final class AiSettingsDtos {
    private AiSettingsDtos() {
    }

    public record AiModelsResponse(AiModelSelection current, List<ProviderOption> providers) {
    }

    public record UpdateAiModelRequest(
            @NotBlank @Size(max = 30) String provider,
            @NotBlank @Size(max = 80) String model) {
    }
}
