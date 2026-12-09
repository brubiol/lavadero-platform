package com.lavadero.api.reports.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class DailySummaryDayWindowTest {
    private static final LocalDate DAY = LocalDate.of(2026, 12, 9);

    @Test
    void should_start_business_day_at_monterrey_midnight_when_building_day_window() {
        assertThat(DailySummaryService.startInstant(DAY)).isEqualTo(Instant.parse("2026-12-09T06:00:00Z"));
        assertThat(DailySummaryService.endInstant(DAY)).isEqualTo(Instant.parse("2026-12-10T05:59:59.999999999Z"));
    }

    @Test
    void should_count_evening_sale_in_same_business_day_when_sold_after_6pm_local() {
        Instant eightPmLocal = Instant.parse("2026-12-10T02:00:00Z");

        assertThat(eightPmLocal).isBetween(DailySummaryService.startInstant(DAY), DailySummaryService.endInstant(DAY));
        assertThat(eightPmLocal).isBefore(DailySummaryService.startInstant(DAY.plusDays(1)));
    }
}
