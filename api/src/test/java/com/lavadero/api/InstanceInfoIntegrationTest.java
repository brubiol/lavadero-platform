package com.lavadero.api;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A real business instance must never advertise demo accounts. Runs with the
 * security chain on so the endpoint is proven reachable without a token.
 */
@SpringBootTest(properties = "lavadero.auth.enabled=true")
class InstanceInfoIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    MockMvc mvc;

    @Test
    void should_report_not_demo_and_no_accounts_when_demo_mode_is_off() throws Exception {
        mvc.perform(get("/api/v1/public/instance-info"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.demo").value(false))
                .andExpect(jsonPath("$.demoAccounts").isEmpty());
    }
}
