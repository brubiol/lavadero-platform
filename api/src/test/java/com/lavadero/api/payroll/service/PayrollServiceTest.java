package com.lavadero.api.payroll.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.lavadero.api.attendance.repository.AttendanceRepository;
import com.lavadero.api.audit.service.AuditService;
import com.lavadero.api.catalog.domain.Employee;
import com.lavadero.api.catalog.domain.PayrollType;
import com.lavadero.api.catalog.repository.EmployeeRepository;
import com.lavadero.api.money.domain.Expense;
import com.lavadero.api.money.repository.EmployeeAdvanceRepository;
import com.lavadero.api.money.repository.ExpenseRepository;
import com.lavadero.api.operations.domain.BusinessDay;
import com.lavadero.api.operations.domain.Shift;
import com.lavadero.api.operations.domain.ShiftType;
import com.lavadero.api.operations.domain.Ticket;
import com.lavadero.api.operations.domain.TicketAssignment;
import com.lavadero.api.operations.repository.TicketAssignmentRepository;
import com.lavadero.api.payroll.domain.PayrollAdjustment;
import com.lavadero.api.payroll.domain.PayrollAdjustmentType;
import com.lavadero.api.payroll.domain.PayrollEntry;
import com.lavadero.api.payroll.domain.PayrollPeriod;
import com.lavadero.api.payroll.domain.PayrollPeriodStatus;
import com.lavadero.api.payroll.repository.DebtLedgerRepository;
import com.lavadero.api.payroll.repository.PayrollAdjustmentRepository;
import com.lavadero.api.payroll.repository.PayrollDayRepository;
import com.lavadero.api.payroll.repository.PayrollEntryRepository;
import com.lavadero.api.payroll.repository.PayrollPeriodRepository;
import com.lavadero.api.payroll.web.PayrollDtos.CreatePayrollAdjustmentRequest;
import com.lavadero.api.payroll.web.PayrollDtos.CreatePayrollPeriodRequest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class PayrollServiceTest {
    private static final Long PERIOD_ID = 7L;
    private static final LocalDate SUNDAY = LocalDate.of(2026, 12, 6);
    private static final LocalDate SATURDAY = SUNDAY.plusDays(6);

    @Mock PayrollPeriodRepository periods;
    @Mock PayrollEntryRepository entries;
    @Mock PayrollDayRepository days;
    @Mock PayrollAdjustmentRepository adjustments;
    @Mock DebtLedgerRepository debtLedger;
    @Mock EmployeeRepository employees;
    @Mock EmployeeAdvanceRepository advances;
    @Mock ExpenseRepository expenses;
    @Mock TicketAssignmentRepository ticketAssignments;
    @Mock AttendanceRepository attendance;
    @Mock DebtLedgerService debtLedgerService;
    @Mock AuditService audit;

    @InjectMocks PayrollService payroll;

    PayrollPeriod period;

    @BeforeEach
    void setUp() {
        period = new PayrollPeriod(SUNDAY, SATURDAY);
    }

    // Owner-confirmed policy: 2 faltas drop the per-car rate to $15 for the whole week, 3 or more to $10.
    @ParameterizedTest(name = "{0} faltas -> ${1}/car -> ${2} for 10 cars")
    @CsvSource({"0, 30.00, 300.00", "1, 30.00, 300.00", "2, 15.00, 150.00", "3, 10.00, 100.00", "5, 10.00, 100.00"})
    void should_cut_per_car_rate_for_the_whole_week_when_washer_has_faltas(long faltas, String rate, String pay) {
        Employee washer = commissionWasher(21L);
        givenWashes(cars(washer, 10, ShiftType.MATUTINO, "100.00"));
        when(attendance.countAbsences(21L, SUNDAY, SATURDAY)).thenReturn(faltas);
        when(debtLedgerService.balance(washer)).thenReturn(money("0.00"));

        PayrollEntry entry = computeSingleEntry();

        assertThat(entry.getCarsWashed()).isEqualByComparingTo("10.00");
        assertThat(entry.getCommissions()).isEqualByComparingTo(pay);
        assertThat(entry.getNetPay()).isEqualByComparingTo(pay);
    }

    @Test
    void should_pay_out_of_shift_rate_when_washer_works_the_other_turno() {
        Employee washer = commissionWasher(21L);
        when(washer.getPrimaryShift()).thenReturn("MATUTINO");
        List<TicketAssignment> week = new ArrayList<>(cars(washer, 3, ShiftType.MATUTINO, "100.00"));
        week.addAll(cars(washer, 2, ShiftType.VESPERTINO, "100.00"));
        givenWashes(week);
        when(attendance.countAbsences(21L, SUNDAY, SATURDAY)).thenReturn(0L);
        when(debtLedgerService.balance(washer)).thenReturn(money("0.00"));

        PayrollEntry entry = computeSingleEntry();

        // 3 in-shift cars at $30 + 2 out-of-shift cars at $20
        assertThat(entry.getCommissions()).isEqualByComparingTo("130.00");
    }

    @Test
    void should_pay_half_a_car_each_when_two_washers_share_a_car() {
        Employee washer = commissionWasher(21L);
        givenWashes(cars(washer, 1, ShiftType.MATUTINO, "50.00"));
        when(attendance.countAbsences(21L, SUNDAY, SATURDAY)).thenReturn(0L);
        when(debtLedgerService.balance(washer)).thenReturn(money("0.00"));

        PayrollEntry entry = computeSingleEntry();

        assertThat(entry.getCarsWashed()).isEqualByComparingTo("0.50");
        assertThat(entry.getCommissions()).isEqualByComparingTo("15.00");
    }

    @Test
    void should_deduct_debt_from_pay_when_washer_owes_less_than_he_earned() {
        Employee washer = commissionWasher(21L);
        givenWashes(cars(washer, 10, ShiftType.MATUTINO, "100.00"));
        when(attendance.countAbsences(21L, SUNDAY, SATURDAY)).thenReturn(0L);
        when(debtLedgerService.balance(washer)).thenReturn(money("120.00"));

        PayrollEntry entry = computeSingleEntry();

        assertThat(entry.getGrossPay()).isEqualByComparingTo("300.00");
        assertThat(entry.getAdvancesDeducted()).isEqualByComparingTo("120.00");
        assertThat(entry.getNetPay()).isEqualByComparingTo("180.00");
        verify(debtLedgerService).recordPayrollDeduction(washer, period, money("120.00"));
    }

    @Test
    void should_never_pay_negative_when_debt_is_larger_than_the_week() {
        Employee washer = commissionWasher(21L);
        givenWashes(cars(washer, 10, ShiftType.MATUTINO, "100.00"));
        when(attendance.countAbsences(21L, SUNDAY, SATURDAY)).thenReturn(0L);
        when(debtLedgerService.balance(washer)).thenReturn(money("1000.00"));

        PayrollEntry entry = computeSingleEntry();

        assertThat(entry.getAdvancesDeducted()).isEqualByComparingTo("300.00");
        assertThat(entry.getNetPay()).isEqualByComparingTo("0.00");
    }

    @Test
    void should_add_rest_day_pay_and_car_bonus_when_salaried_worker_attends_all_week() {
        Employee cajera = salariedWorker(31L);
        when(employees.findByActiveTrueOrderByFullNameAsc()).thenReturn(List.of(cajera));
        givenWashes(cars(cajera, 10, ShiftType.MATUTINO, "100.00"));
        when(attendance.countAbsences(31L, SUNDAY, SATURDAY)).thenReturn(0L);
        when(attendance.countPresentDays(31L, SUNDAY, SATURDAY)).thenReturn(7L);
        when(debtLedgerService.balance(cajera)).thenReturn(money("0.00"));

        PayrollEntry entry = computeSingleEntry();

        // $1200 base + rest day ($1200/6 = $200 + $50 premium) + 10 cars x $5 bonus
        assertThat(entry.getBaseSalary()).isEqualByComparingTo("1200.00");
        assertThat(entry.getRestDayPay()).isEqualByComparingTo("250.00");
        assertThat(entry.getCarsBonus()).isEqualByComparingTo("50.00");
        assertThat(entry.getGrossPay()).isEqualByComparingTo("1500.00");
    }

    @Test
    void should_deduct_a_day_plus_penalty_when_salaried_worker_misses_a_day() {
        Employee cajera = salariedWorker(31L);
        when(employees.findByActiveTrueOrderByFullNameAsc()).thenReturn(List.of(cajera));
        when(ticketAssignments.findActiveInDateRange(SUNDAY, SATURDAY)).thenReturn(List.of());
        when(attendance.countAbsences(31L, SUNDAY, SATURDAY)).thenReturn(1L);
        when(attendance.countPresentDays(31L, SUNDAY, SATURDAY)).thenReturn(5L);
        when(debtLedgerService.balance(cajera)).thenReturn(money("0.00"));

        PayrollEntry entry = computeSingleEntry();

        // no rest-day pay; one absence costs a day ($200) plus the $100 penalty
        assertThat(entry.getRestDayPay()).isEqualByComparingTo("0.00");
        assertThat(entry.getAbsenceDeduction()).isEqualByComparingTo("300.00");
        assertThat(entry.getGrossPay()).isEqualByComparingTo("900.00");
    }

    @Test
    void should_book_total_gross_as_a_nomina_expense_when_computing() {
        Employee washer = commissionWasher(21L);
        givenWashes(cars(washer, 10, ShiftType.MATUTINO, "100.00"));
        when(attendance.countAbsences(21L, SUNDAY, SATURDAY)).thenReturn(0L);
        when(debtLedgerService.balance(washer)).thenReturn(money("50.00"));

        computeSingleEntry();

        ArgumentCaptor<Expense> nomina = ArgumentCaptor.forClass(Expense.class);
        verify(expenses).save(nomina.capture());
        assertThat(nomina.getValue().getAmount()).isEqualByComparingTo("300.00");
        assertThat(period.getStatus()).isEqualTo(PayrollPeriodStatus.COMPUTED);
        verify(audit).record(eq("PAYROLL_COMPUTED"), eq("PAYROLL_PERIOD"), any(), any(), anyString());
    }

    @Test
    void should_refuse_to_recompute_and_touch_nothing_when_period_is_locked() {
        period.markComputed();
        period.lock();
        when(periods.findById(PERIOD_ID)).thenReturn(Optional.of(period));

        assertThatThrownBy(() -> payroll.compute(PERIOD_ID))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Locked payroll periods cannot be recomputed");

        verifyNoInteractions(entries, days, debtLedger, ticketAssignments, expenses, audit);
    }

    @Test
    void should_refuse_to_lock_when_period_was_never_computed() {
        when(periods.findById(PERIOD_ID)).thenReturn(Optional.of(period));

        assertThatThrownBy(() -> payroll.lock(PERIOD_ID))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Payroll period must be computed before locking");

        verify(periods, never()).save(any());
    }

    @Test
    void should_reject_period_when_it_does_not_start_on_sunday() {
        assertThatThrownBy(() -> payroll.createPeriod(new CreatePayrollPeriodRequest(SUNDAY.plusDays(1))))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Payroll period must start on Sunday");

        verifyNoInteractions(periods, audit);
    }

    @Test
    void should_flag_adjustment_when_it_is_over_1000() {
        givenAdjustmentTarget();

        payroll.createAdjustment(PERIOD_ID, adjustment("1000.01"));

        verify(audit).recordFlagged(eq("PAYROLL_ADJUSTMENT_LARGE"), eq("PAYROLL_ADJUSTMENT"), any(), anyString(),
                anyString());
    }

    @Test
    void should_not_flag_adjustment_when_it_is_exactly_1000() {
        givenAdjustmentTarget();

        payroll.createAdjustment(PERIOD_ID, adjustment("1000.00"));

        verify(audit).record(eq("PAYROLL_ADJUSTMENT_CREATED"), eq("PAYROLL_ADJUSTMENT"), any(), anyString(),
                anyString());
        verify(audit, never()).recordFlagged(anyString(), anyString(), any(), any(), any());
    }

    @Test
    void should_reject_adjustment_when_period_is_locked() {
        period.markComputed();
        period.lock();
        when(periods.findById(PERIOD_ID)).thenReturn(Optional.of(period));

        assertThatThrownBy(() -> payroll.createAdjustment(PERIOD_ID, adjustment("50.00")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Locked payroll periods cannot be changed");

        verifyNoInteractions(adjustments, audit);
    }

    private PayrollEntry computeSingleEntry() {
        when(periods.findById(PERIOD_ID)).thenReturn(Optional.of(period));
        payroll.compute(PERIOD_ID);
        ArgumentCaptor<PayrollEntry> saved = ArgumentCaptor.forClass(PayrollEntry.class);
        verify(entries).save(saved.capture());
        return saved.getValue();
    }

    private void givenWashes(List<TicketAssignment> assignments) {
        when(ticketAssignments.findActiveInDateRange(SUNDAY, SATURDAY)).thenReturn(assignments);
    }

    private void givenAdjustmentTarget() {
        when(periods.findById(PERIOD_ID)).thenReturn(Optional.of(period));
        when(employees.findById(21L)).thenReturn(Optional.of(mock(Employee.class)));
        when(adjustments.save(any(PayrollAdjustment.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private static CreatePayrollAdjustmentRequest adjustment(String amount) {
        return new CreatePayrollAdjustmentRequest(21L, PayrollAdjustmentType.EARNING, new BigDecimal(amount),
                "Bono por limpieza", null);
    }

    private static Employee commissionWasher(Long id) {
        Employee washer = mock(Employee.class);
        when(washer.getId()).thenReturn(id);
        when(washer.getPayrollType()).thenReturn(PayrollType.COMMISSION);
        when(washer.getCommissionRate()).thenReturn(money("30.00"));
        when(washer.getOutOfShiftCommissionRate()).thenReturn(money("20.00"));
        return washer;
    }

    private static Employee salariedWorker(Long id) {
        Employee worker = mock(Employee.class);
        when(worker.getId()).thenReturn(id);
        when(worker.getPayrollType()).thenReturn(PayrollType.SALARY);
        when(worker.getBaseWeeklySalary()).thenReturn(money("1200.00"));
        // Only read when the worker attends all 7 days and earns rest-day pay.
        lenient().when(worker.getRestDayPremium()).thenReturn(money("50.00"));
        when(worker.getAbsenceDayPenalty()).thenReturn(money("100.00"));
        when(worker.getProductivityBonusRate()).thenReturn(money("5.00"));
        return worker;
    }

    // One assignment per car; sharePct is the washer's slice of that car (100 = whole car).
    private static List<TicketAssignment> cars(Employee washer, int count, ShiftType shiftType, String sharePct) {
        List<TicketAssignment> result = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            Shift shift = mock(Shift.class);
            when(shift.getShiftType()).thenReturn(shiftType);
            BusinessDay day = mock(BusinessDay.class);
            when(day.getBusinessDate()).thenReturn(SUNDAY.plusDays(1));
            Ticket ticket = mock(Ticket.class);
            when(ticket.getPriceAmount()).thenReturn(money("150.00"));
            when(ticket.getShift()).thenReturn(shift);
            when(ticket.getBusinessDay()).thenReturn(day);
            TicketAssignment assignment = mock(TicketAssignment.class);
            when(assignment.getEmployee()).thenReturn(washer);
            when(assignment.getSharePct()).thenReturn(new BigDecimal(sharePct));
            when(assignment.getTicket()).thenReturn(ticket);
            result.add(assignment);
        }
        return result;
    }

    private static BigDecimal money(String value) {
        return new BigDecimal(value);
    }
}
