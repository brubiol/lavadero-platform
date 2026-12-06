package com.lavadero.api;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "lavadero.auth.enabled=true",
        "lavadero.demo.enabled=true",
        "lavadero.demo.password=demo-public-pass"
})
class DemoInstanceInfoIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    MockMvc mvc;

    @Test
    void should_list_one_account_per_role_when_demo_mode_is_on() throws Exception {
        mvc.perform(get("/api/v1/public/instance-info"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.demo").value(true))
                .andExpect(jsonPath("$.demoAccounts[*].role", containsInAnyOrder("DUENO", "GERENTE", "OPERADOR")))
                .andExpect(jsonPath("$.demoAccounts[*].username",
                        containsInAnyOrder("demo-dueno", "demo-gerente", "demo-operador")))
                .andExpect(jsonPath("$.demoAccounts[*].password", everyItem(is("demo-public-pass"))));
    }
}
