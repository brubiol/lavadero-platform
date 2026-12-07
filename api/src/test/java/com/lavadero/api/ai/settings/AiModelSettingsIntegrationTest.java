package com.lavadero.api.ai.settings;

import com.lavadero.api.AbstractIntegrationTest;
import com.lavadero.api.ai.settings.repository.AiModelSettingRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Only the Claude key is set (and it's fake): these tests exercise selection and
// validation, never an upstream model call.
@TestPropertySource(properties = "lavadero.ai.anthropic.api-key=test-only-not-a-real-key")
class AiModelSettingsIntegrationTest extends AbstractIntegrationTest {
    @Autowired
    MockMvc mvc;

    @Autowired
    AiModelSettingRepository settings;

    @AfterEach
    void clearSavedChoice() {
        settings.deleteAll();
    }

    @Test
    void should_list_providers_with_configured_flags_when_only_anthropic_key_set() throws Exception {
        mvc.perform(get("/api/v1/ai/models"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.providers[0].id").value("openai"))
                .andExpect(jsonPath("$.providers[0].configured").value(false))
                .andExpect(jsonPath("$.providers[0].models[0]").value("gpt-5.4"))
                .andExpect(jsonPath("$.providers[1].id").value("anthropic"))
                .andExpect(jsonPath("$.providers[1].configured").value(true))
                .andExpect(jsonPath("$.current.provider").value("anthropic"))
                .andExpect(jsonPath("$.current.model").value("claude-opus-5-5"));
    }

    @Test
    void should_save_default_model_when_provider_is_configured() throws Exception {
        mvc.perform(put("/api/v1/ai/settings/model")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"provider": "anthropic", "model": "claude-sonnet-5-5"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.current.model").value("claude-sonnet-5-5"));

        mvc.perform(get("/api/v1/ai/models"))
                .andExpect(jsonPath("$.current.provider").value("anthropic"))
                .andExpect(jsonPath("$.current.model").value("claude-sonnet-5-5"));
    }

    @Test
    void should_return_400_when_model_not_in_catalog() throws Exception {
        mvc.perform(put("/api/v1/ai/settings/model")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"provider": "anthropic", "model": "claude-made-up"}
                                """))
                .andExpect(status().isBadRequest());
    }

    @Test
    void should_return_400_when_provider_has_no_api_key() throws Exception {
        mvc.perform(put("/api/v1/ai/settings/model")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"provider": "openai", "model": "gpt-5.4"}
                                """))
                .andExpect(status().isBadRequest());
    }

    @Test
    void should_return_400_when_chat_override_provider_has_no_api_key() throws Exception {
        mvc.perform(post("/api/v1/ai/chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"message": "hola", "from": "2026-01-01", "to": "2026-01-01",
                                 "provider": "openai", "model": "gpt-5.4"}
                                """))
                .andExpect(status().isBadRequest());
    }
}
