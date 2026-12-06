package com.lavadero.api.ai.provider;

import com.lavadero.api.ai.domain.AiFeatureType;

/** {@code selection} is a per-request provider/model override; null means the owner's saved default. */
public record AiRequest(AiFeatureType featureType, String systemPrompt, String userPrompt, AiModelSelection selection) {
    public AiRequest(AiFeatureType featureType, String systemPrompt, String userPrompt) {
        this(featureType, systemPrompt, userPrompt, null);
    }
}
