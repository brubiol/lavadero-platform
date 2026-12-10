package com.lavadero.api.corrections.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.lavadero.api.audit.service.AuditService;
import com.lavadero.api.cash.repository.ShiftCloseSummaryRepository;
import com.lavadero.api.operations.domain.BusinessDay;
import com.lavadero.api.operations.domain.Shift;
import com.lavadero.api.operations.domain.ShiftStatus;
import com.lavadero.api.operations.domain.ShiftType;
import com.lavadero.api.operations.repository.ShiftRepository;
import com.lavadero.api.payroll.domain.PayrollPeriod;
import com.lavadero.api.payroll.domain.PayrollPeriodStatus;
import com.lavadero.api.payroll.repository.PayrollPeriodRepository;
import java.time.LocalDate;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class CorrectionServiceTest {
    private static final Long SHIFT_ID = 1L;
    private static final Long PERIOD_ID = 7L;

    @Mock ShiftRepository shifts;
    @Mock ShiftCloseSummaryRepository closeSummaries;
    @Mock PayrollPeriodRepository payrollPeriods;
    @Mock AuditService audit;

    @InjectMocks CorrectionService corrections;

    @Test
    void should_drop_saved_corte_reopen_and_audit_reason_when_owner_reopens_closed_shift() {
        Shift shift = new Shift(new BusinessDay(LocalDate.of(2026, 12, 9)), ShiftType.VESPERTINO);
        shift.close();
        when(shifts.findById(SHIFT_ID)).thenReturn(Optional.of(shift));
        when(shifts.save(shift)).thenReturn(shift);

        Shift reopened = corrections.reopenShift(SHIFT_ID, "Faltó registrar un gasto");

        assertThat(reopened.getStatus()).isEqualTo(ShiftStatus.OPEN);
        assertThat(reopened.getClosedAt()).isNull();
        InOrder order = inOrder(closeSummaries, shifts, audit);
        order.verify(closeSummaries).deleteByShiftId(SHIFT_ID);
        order.verify(shifts).save(shift);
        order.verify(audit).record(eq("SHIFT_REOPENED"), eq("SHIFT"), eq(SHIFT_ID), eq("Faltó registrar un gasto"),
                eq("2026-12-09"));
    }

    @Test
    void should_refuse_and_keep_corte_when_shift_is_still_open() {
        Shift open = new Shift(new BusinessDay(LocalDate.of(2026, 12, 9)), ShiftType.MATUTINO);
        when(shifts.findById(SHIFT_ID)).thenReturn(Optional.of(open));

        assertThatThrownBy(() -> corrections.reopenShift(SHIFT_ID, "x"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Only CLOSED shifts can be reopened");

        verifyNoInteractions(closeSummaries, audit);
        verify(shifts, never()).save(any());
    }

    @Test
    void should_unlock_and_audit_when_owner_unlocks_a_locked_payroll_week() {
        PayrollPeriod week = new PayrollPeriod(LocalDate.of(2026, 11, 29), LocalDate.of(2026, 12, 5));
        week.markComputed();
        week.lock();
        when(payrollPeriods.findById(PERIOD_ID)).thenReturn(Optional.of(week));

        corrections.unlockPayrollPeriod(PERIOD_ID, "Faltó una falta");

        assertThat(week.getStatus()).isNotEqualTo(PayrollPeriodStatus.LOCKED);
        verify(payrollPeriods).save(week);
        verify(audit).record(eq("PAYROLL_UNLOCKED"), eq("PAYROLL_PERIOD"), eq(PERIOD_ID), eq("Faltó una falta"),
                eq("2026-11-29 al 2026-12-05"));
    }

    @Test
    void should_refuse_unlock_when_payroll_week_is_not_locked() {
        PayrollPeriod week = new PayrollPeriod(LocalDate.of(2026, 11, 29), LocalDate.of(2026, 12, 5));
        when(payrollPeriods.findById(PERIOD_ID)).thenReturn(Optional.of(week));

        assertThatThrownBy(() -> corrections.unlockPayrollPeriod(PERIOD_ID, "x"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Only LOCKED payroll periods can be unlocked");

        verifyNoInteractions(audit);
    }
}
