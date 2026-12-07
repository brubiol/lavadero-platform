package com.lavadero.api.ai.settings.web;

import com.lavadero.api.ai.settings.service.AiSettingsService;
import com.lavadero.api.ai.settings.web.AiSettingsDtos.AiModelsResponse;
import com.lavadero.api.ai.settings.web.AiSettingsDtos.UpdateAiModelRequest;
import jakarta.validation.Valid;
import java.security.Principal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/ai")
public class AiSettingsController {
    private final AiSettingsService settings;

    public AiSettingsController(AiSettingsService settings) {
        this.settings = settings;
    }

    @GetMapping("/models")
    public AiModelsResponse models() {
        return settings.models();
    }

    @PutMapping("/settings/model")
    public AiModelsResponse updateModel(@Valid @RequestBody UpdateAiModelRequest request, Principal principal) {
        return settings.update(request.provider(), request.model(), principal == null ? null : principal.getName());
    }
}
