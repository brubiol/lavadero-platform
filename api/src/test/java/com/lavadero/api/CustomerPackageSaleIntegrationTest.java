package com.lavadero.api;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CustomerPackageSaleIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    JdbcTemplate jdbc;

    long serviceTypeId;
    long vehicleSizeId;

    @BeforeEach
    void catalog() {
        serviceTypeId = jdbc.queryForObject("select id from service_types where code = 'LAV_ASPIRADO'", Long.class);
        vehicleSizeId = jdbc.queryForObject("select id from vehicle_sizes where code = 'CHICO'", Long.class);
    }

    @Test
    void should_count_customer_package_cash_in_corte_and_daily_totals_when_bought_on_profile() throws Exception {
        LocalDate date = LocalDate.of(2031, 5, 12);
        long businessDayId = openBusinessDay(date);
        long shiftId = openShift(businessDayId);
        long customerId = createCustomer("Ana Paquete Corte");

        mvc.perform(post("/api/v1/customers/" + customerId + "/packages")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(buyJson(5, "500.00", shiftId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.remaining").value(5));

        mvc.perform(get("/api/v1/shifts/" + shiftId + "/close-summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prepaidPackagesTotal").value(500.00))
                .andExpect(jsonPath("$.expectedCash").value(500.00));

        mvc.perform(get("/api/v1/reports/daily-summary?date=" + date))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prepaidSalesRevenue").value(500.00));

        mvc.perform(get("/api/v1/prepaid-packages?business_day_id=" + businessDayId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].washesIncluded").value(5))
                .andExpect(jsonPath("$[0].notes").value(org.hamcrest.Matchers.startsWith("Cliente Ana Paquete Corte · 5 lavados")));
    }

    @Test
    void should_reject_purchase_and_save_nothing_when_shift_is_closed() throws Exception {
        long businessDayId = openBusinessDay(LocalDate.of(2031, 5, 13));
        long shiftId = openShift(businessDayId);
        jdbc.update("update shifts set status = 'CLOSED' where id = ?", shiftId);
        long customerId = createCustomer("Cliente Turno Cerrado");

        mvc.perform(post("/api/v1/customers/" + customerId + "/packages")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(buyJson(5, "500.00", shiftId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Shift must be OPEN"));

        assertThat(jdbc.queryForObject("select count(*) from customer_packages where customer_id = ?",
                Long.class, customerId)).isZero();
    }

    @Test
    void should_not_record_a_sale_when_package_is_free() throws Exception {
        long businessDayId = openBusinessDay(LocalDate.of(2031, 5, 14));
        long shiftId = openShift(businessDayId);
        long customerId = createCustomer("Cliente Paquete Regalo");

        mvc.perform(post("/api/v1/customers/" + customerId + "/packages")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(buyJson(3, "0.00", shiftId)))
                .andExpect(status().isCreated());

        mvc.perform(get("/api/v1/prepaid-packages?business_day_id=" + businessDayId))
                .andExpect(jsonPath("$", hasSize(0)));
    }

    private String buyJson(int washes, String amountPaid, long shiftId) {
        return """
                {
                  "serviceTypeId": %d,
                  "vehicleSizeId": %d,
                  "washesTotal": %d,
                  "amountPaid": %s,
                  "paymentMethod": "CASH",
                  "shiftId": %d
                }
                """.formatted(serviceTypeId, vehicleSizeId, washes, amountPaid, shiftId);
    }

    private long createCustomer(String name) throws Exception {
        return idFrom(mvc.perform(post("/api/v1/customers")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "%s"}
                                """.formatted(name)))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private long openBusinessDay(LocalDate date) throws Exception {
        return idFrom(mvc.perform(post("/api/v1/business-days/open")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"businessDate": "%s"}
                                """.formatted(date)))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private long openShift(long businessDayId) throws Exception {
        return idFrom(mvc.perform(post("/api/v1/shifts/open")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"businessDayId": %d, "shiftType": "MATUTINO"}
                                """.formatted(businessDayId)))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private long idFrom(MvcResult result) throws Exception {
        JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
        return json.get("id").asLong();
    }
}
