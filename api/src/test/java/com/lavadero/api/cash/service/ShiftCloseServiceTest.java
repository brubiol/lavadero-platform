package com.lavadero.api.cash.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.lavadero.api.audit.service.AuditService;
import com.lavadero.api.cash.domain.CashCount;
import com.lavadero.api.cash.domain.ShiftCloseSummary;
import com.lavadero.api.cash.event.ShiftClosedEvent;
import com.lavadero.api.cash.repository.CashCountRepository;
import com.lavadero.api.cash.repository.ShiftCloseSummaryRepository;
import com.lavadero.api.cash.web.ShiftCloseDtos.CloseShiftRequest;
import com.lavadero.api.cash.web.ShiftCloseDtos.ShiftCloseSummaryResponse;
import com.lavadero.api.inventory.repository.ProductMovementRepository;
import com.lavadero.api.money.repository.EmployeeAdvanceRepository;
import com.lavadero.api.money.repository.ExpenseRepository;
import com.lavadero.api.money.repository.WithdrawalRepository;
import com.lavadero.api.operations.domain.BusinessDay;
import com.lavadero.api.operations.domain.PaymentMethod;
import com.lavadero.api.operations.domain.Shift;
import com.lavadero.api.operations.domain.ShiftStatus;
import com.lavadero.api.operations.domain.TicketStatus;
import com.lavadero.api.operations.repository.PrepaidPackageRepository;
import com.lavadero.api.operations.repository.ShiftRepository;
import com.lavadero.api.operations.repository.TicketRepository;
import com.lavadero.api.payroll.repository.DebtPaymentRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;

@ExtendWith(MockitoExtension.class)
class ShiftCloseServiceTest {
    private static final Long SHIFT_ID = 1L;
    private static final Long CASH_COUNT_ID = 10L;
    private static final LocalDate BUSINESS_DATE = LocalDate.of(2026, 12, 10);

    @Mock ShiftRepository shifts;
    @Mock TicketRepository tickets;
    @Mock ExpenseRepository expenses;
    @Mock WithdrawalRepository withdrawals;
    @Mock EmployeeAdvanceRepository advances;
    @Mock DebtPaymentRepository debtPayments;
    @Mock CashCountRepository cashCounts;
    @Mock ShiftCloseSummaryRepository closeSummaries;
    @Mock PrepaidPackageRepository prepaidPackages;
    @Mock ProductMovementRepository inventoryMovements;
    @Mock AuditService audit;
    @Mock ApplicationEventPublisher events;

    @InjectMocks ShiftCloseService service;

    Shift shift;
    CashCount cashCount;

    @BeforeEach
    void setUp() {
        BusinessDay day = mock(BusinessDay.class);
        shift = mock(Shift.class);
        cashCount = mock(CashCount.class);
        // lenient: not every test reaches the code that reads these.
        lenient().when(day.getBusinessDate()).thenReturn(BUSINESS_DATE);
        lenient().when(shift.getId()).thenReturn(SHIFT_ID);
        lenient().when(shift.getStatus()).thenReturn(ShiftStatus.OPEN);
        lenient().when(shift.getBusinessDay()).thenReturn(day);
        lenient().when(cashCount.getShift()).thenReturn(shift);
        lenient().when(closeSummaries.existsByShiftId(SHIFT_ID)).thenReturn(false);
        lenient().when(shifts.findById(SHIFT_ID)).thenReturn(Optional.of(shift));
        lenient().when(cashCounts.findById(CASH_COUNT_ID)).thenReturn(Optional.of(cashCount));
    }

    @Test
    void should_save_summary_audit_and_publish_event_when_cash_matches() {
        stubShiftTotals();
        when(cashCount.getTotalCounted()).thenReturn(money("800.00"));
        when(closeSummaries.save(any(ShiftCloseSummary.class))).thenAnswer(inv -> inv.getArgument(0));

        ShiftCloseSummaryResponse response = service.close(SHIFT_ID, new CloseShiftRequest(CASH_COUNT_ID, null));

        // expected = 1000 cash tickets + 200 cash packages + 50 store + 100 debt - 150 gastos - 300 retiros - 100 prestamos
        ArgumentCaptor<ShiftCloseSummary> saved = ArgumentCaptor.forClass(ShiftCloseSummary.class);
        verify(closeSummaries).save(saved.capture());
        assertThat(saved.getValue().getExpectedCash()).isEqualByComparingTo("800.00");
        assertThat(saved.getValue().getVariance()).isEqualByComparingTo("0.00");
        assertThat(response.closed()).isTrue();

        verify(shift).close();
        verify(shifts).save(shift);
        verify(audit).record(eq("SHIFT_CLOSED"), eq("SHIFT"), eq(SHIFT_ID), isNull(), contains("variance 0.00"));

        ArgumentCaptor<ShiftClosedEvent> event = ArgumentCaptor.forClass(ShiftClosedEvent.class);
        verify(events).publishEvent(event.capture());
        assertThat(event.getValue()).isEqualTo(new ShiftClosedEvent(SHIFT_ID, BUSINESS_DATE));
    }

    @Test
    void should_leave_card_and_transfer_out_of_expected_cash_when_closing() {
        stubShiftTotals();
        when(tickets.sumRevenueForShiftByPaymentMethod(SHIFT_ID, TicketStatus.ACTIVE, PaymentMethod.CARD))
                .thenReturn(money("5000.00"));
        when(tickets.sumRevenueForShiftByPaymentMethod(SHIFT_ID, TicketStatus.ACTIVE, PaymentMethod.TRANSFER))
                .thenReturn(money("700.00"));
        when(cashCount.getTotalCounted()).thenReturn(money("800.00"));
        when(closeSummaries.save(any(ShiftCloseSummary.class))).thenAnswer(inv -> inv.getArgument(0));

        ShiftCloseSummaryResponse response = service.close(SHIFT_ID, new CloseShiftRequest(CASH_COUNT_ID, null));

        assertThat(response.expectedCash()).isEqualByComparingTo("800.00");
        assertThat(response.variance()).isEqualByComparingTo("0.00");
    }

    @Test
    void should_close_without_reason_when_drawer_has_sobrante() {
        stubShiftTotals();
        when(cashCount.getTotalCounted()).thenReturn(money("820.00"));
        when(closeSummaries.save(any(ShiftCloseSummary.class))).thenAnswer(inv -> inv.getArgument(0));

        ShiftCloseSummaryResponse response = service.close(SHIFT_ID, new CloseShiftRequest(CASH_COUNT_ID, "  "));

        assertThat(response.variance()).isEqualByComparingTo("20.00");
        verify(shift).close();
    }

    @Test
    void should_refuse_to_close_and_publish_nothing_when_faltante_has_no_reason() {
        stubShiftTotals();
        when(cashCount.getTotalCounted()).thenReturn(money("780.00"));

        assertThatThrownBy(() -> service.close(SHIFT_ID, new CloseShiftRequest(CASH_COUNT_ID, null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("closingReason is required when cash is short");

        verify(shift, never()).close();
        verify(shifts, never()).save(any());
        verify(closeSummaries, never()).save(any());
        verifyNoInteractions(audit, events);
    }

    @Test
    void should_close_and_keep_reason_when_faltante_is_explained() {
        stubShiftTotals();
        when(cashCount.getTotalCounted()).thenReturn(money("780.00"));
        when(closeSummaries.save(any(ShiftCloseSummary.class))).thenAnswer(inv -> inv.getArgument(0));

        ShiftCloseSummaryResponse response = service.close(SHIFT_ID,
                new CloseShiftRequest(CASH_COUNT_ID, "  Cambio mal entregado "));

        assertThat(response.variance()).isEqualByComparingTo("-20.00");
        assertThat(response.closingReason()).isEqualTo("Cambio mal entregado");
        verify(audit).record(eq("SHIFT_CLOSED"), eq("SHIFT"), eq(SHIFT_ID), eq("Cambio mal entregado"),
                contains("variance -20.00"));
    }

    @Test
    void should_reject_cash_count_from_another_shift_before_reading_any_totals() {
        Shift otherShift = mock(Shift.class);
        when(otherShift.getId()).thenReturn(2L);
        when(cashCount.getShift()).thenReturn(otherShift);

        assertThatThrownBy(() -> service.close(SHIFT_ID, new CloseShiftRequest(CASH_COUNT_ID, null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Cash count does not belong to shift");

        verifyNoInteractions(tickets, expenses, withdrawals, advances, debtPayments, audit, events);
        verify(shift, never()).close();
    }

    @Test
    void should_reject_second_close_when_shift_already_has_a_summary() {
        when(closeSummaries.existsByShiftId(SHIFT_ID)).thenReturn(true);

        assertThatThrownBy(() -> service.close(SHIFT_ID, new CloseShiftRequest(CASH_COUNT_ID, null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Shift is already closed");

        verify(shifts, never()).findById(anyLong());
        verifyNoInteractions(cashCounts, audit, events);
    }

    @Test
    void should_reject_close_when_shift_is_not_open() {
        when(shift.getStatus()).thenReturn(ShiftStatus.CLOSED);

        assertThatThrownBy(() -> service.close(SHIFT_ID, new CloseShiftRequest(CASH_COUNT_ID, null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Shift must be OPEN to close");

        verifyNoInteractions(cashCounts, audit, events);
    }

    private void stubShiftTotals() {
        when(tickets.sumRevenueForShift(SHIFT_ID, TicketStatus.ACTIVE)).thenReturn(money("1000.00"));
        when(tickets.sumRevenueForShiftByPaymentMethod(SHIFT_ID, TicketStatus.ACTIVE, PaymentMethod.CASH))
                .thenReturn(money("1000.00"));
        lenient().when(tickets.sumRevenueForShiftByPaymentMethod(SHIFT_ID, TicketStatus.ACTIVE, PaymentMethod.CARD))
                .thenReturn(money("0.00"));
        lenient().when(tickets.sumRevenueForShiftByPaymentMethod(SHIFT_ID, TicketStatus.ACTIVE, PaymentMethod.TRANSFER))
                .thenReturn(money("0.00"));
        when(prepaidPackages.sumAmountForShift(SHIFT_ID)).thenReturn(money("200.00"));
        when(prepaidPackages.sumAmountForShiftByPaymentMethod(SHIFT_ID, PaymentMethod.CASH)).thenReturn(money("200.00"));
        when(inventoryMovements.sumSalesForShift(SHIFT_ID)).thenReturn(money("50.00"));
        when(debtPayments.sumForShift(SHIFT_ID)).thenReturn(money("100.00"));
        when(expenses.sumForShift(SHIFT_ID)).thenReturn(money("150.00"));
        when(withdrawals.sumForShift(SHIFT_ID)).thenReturn(money("300.00"));
        when(advances.sumForShift(SHIFT_ID)).thenReturn(money("100.00"));
    }

    private static BigDecimal money(String value) {
        return new BigDecimal(value);
    }
}
