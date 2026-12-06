package com.lavadero.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lavadero.api.payroll.domain.PayrollPeriod;
import com.lavadero.api.payroll.repository.PayrollPeriodRepository;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

class AttendanceIntegrationTest extends AbstractIntegrationTest {
    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    PayrollPeriodRepository payrollPeriods;

    private final LocalDate today = LocalDate.now(ZoneId.of("America/Monterrey"));

    @Test
    void should_reject_a_falta_recorded_ahead_of_time() throws Exception {
        long employeeId = createEmployee("ATT Future Falta");

        record(employeeId, today.plusDays(3), "ABSENT")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Only rest days and permissions can be recorded ahead of time"));
    }

    @Test
    void should_allow_a_planned_rest_day_ahead_of_time() throws Exception {
        long employeeId = createEmployee("ATT Future Rest");

        record(employeeId, today.plusDays(3), "REST_DAY").andExpect(status().isCreated());
    }

    @Test
    void should_not_stamp_clock_in_when_marking_a_past_day_present() throws Exception {
        long employeeId = createEmployee("ATT Past Present");

        record(employeeId, today.minusDays(2), "PRESENT")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.clockIn").doesNotExist());
        record(createEmployee("ATT Today Present"), today, "PRESENT")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.clockIn").exists());
    }

    @Test
    void should_reject_attendance_changes_when_payroll_week_is_locked() throws Exception {
        long employeeId = createEmployee("ATT Locked Week");
        LocalDate sunday = LocalDate.of(2018, 4, 1);
        MvcResult created = record(employeeId, sunday.plusDays(2), "ABSENT")
                .andExpect(status().isCreated())
                .andReturn();
        long recordId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        PayrollPeriod period = new PayrollPeriod(sunday, sunday.plusDays(6));
        period.lock();
        payrollPeriods.save(period);

        record(employeeId, sunday.plusDays(3), "PRESENT")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Payroll for this week is locked; attendance can no longer change"));
        mvc.perform(patch("/api/v1/attendance/" + recordId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "PRESENT"}
                                """))
                .andExpect(status().isBadRequest());
    }

    private org.springframework.test.web.servlet.ResultActions record(long employeeId, LocalDate date, String status)
            throws Exception {
        return mvc.perform(post("/api/v1/attendance")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"employeeId": %d, "workDate": "%s", "status": "%s"}
                        """.formatted(employeeId, date, status)));
    }

    private long createEmployee(String fullName) throws Exception {
        MvcResult result = mvc.perform(post("/api/v1/employees")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName": "%s"}
                                """.formatted(fullName)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }
}
