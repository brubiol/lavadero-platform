package com.lavadero.api.ai.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class AiInsightAlertBaselineTest {

    @Test
    void should_scale_week_total_to_one_day_average_when_range_is_single_day() {
        assertThat(AiInsightService.scaleToRange(new BigDecimal("235"), 7, 1)).isEqualByComparingTo("33.57");
    }

    @Test
    void should_keep_baseline_total_when_range_matches_baseline_length() {
        assertThat(AiInsightService.scaleToRange(new BigDecimal("30315.00"), 7, 7)).isEqualByComparingTo("30315.00");
    }

    @Test
    void should_not_flag_typical_day_when_compared_with_daily_average() {
        BigDecimal expectedCars = AiInsightService.scaleToRange(new BigDecimal("235"), 7, 1);
        BigDecimal dropThreshold = expectedCars.multiply(new BigDecimal("0.75"));

        assertThat(new BigDecimal("30")).isGreaterThan(dropThreshold);
        assertThat(new BigDecimal("23")).isLessThan(dropThreshold);
    }
}
