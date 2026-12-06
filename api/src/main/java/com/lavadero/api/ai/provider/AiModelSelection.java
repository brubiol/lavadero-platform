package com.lavadero.api.ai.provider;

public record AiModelSelection(String provider, String model) {
    public static final String OPENAI = "openai";
    public static final String ANTHROPIC = "anthropic";
    public static final String LOCAL = "local";

    public static final AiModelSelection LOCAL_FALLBACK = new AiModelSelection(LOCAL, "local");

    public String label() {
        return provider + ":" + model;
    }
}
