package com.lavadero.api.ai.provider;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class AiModelCatalogTest {

    @Test
    void should_default_to_env_openai_model_when_provider_is_openai_compatible() {
        AiProperties props = new AiProperties();
        props.setProvider("openai-compatible");
        props.setModel("gpt-5.4");

        assertThat(new AiModelCatalog(props).envDefault())
                .isEqualTo(new AiModelSelection(AiModelSelection.OPENAI, "gpt-5.4"));
    }

    @Test
    void should_default_to_claude_when_only_anthropic_key_is_set() {
        AiProperties props = new AiProperties();
        props.getAnthropic().setApiKey("k");

        assertThat(new AiModelCatalog(props).envDefault())
                .isEqualTo(new AiModelSelection(AiModelSelection.ANTHROPIC, "claude-opus-5-5"));
    }

    @Test
    void should_fall_back_to_local_when_ai_is_disabled() {
        AiProperties props = new AiProperties();
        props.setEnabled(false);
        props.getAnthropic().setApiKey("k");

        AiModelCatalog catalog = new AiModelCatalog(props);
        assertThat(catalog.envDefault()).isEqualTo(AiModelSelection.LOCAL_FALLBACK);
        assertThat(catalog.isConfigured(AiModelSelection.ANTHROPIC)).isFalse();
    }

    @Test
    void should_reject_model_from_other_provider_when_checking_catalog() {
        AiModelCatalog catalog = new AiModelCatalog(new AiProperties());

        assertThat(catalog.isAllowed(AiModelSelection.OPENAI, "gpt-5.4")).isTrue();
        assertThat(catalog.isAllowed(AiModelSelection.OPENAI, "claude-opus-5-5")).isFalse();
    }
}
