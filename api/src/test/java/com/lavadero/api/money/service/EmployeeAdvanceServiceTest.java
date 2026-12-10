package com.lavadero.api.money.service;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.lavadero.api.audit.service.AuditService;
import com.lavadero.api.catalog.domain.Employee;
import com.lavadero.api.catalog.repository.EmployeeRepository;
import com.lavadero.api.money.domain.EmployeeAdvance;
import com.lavadero.api.money.repository.EmployeeAdvanceRepository;
import com.lavadero.api.money.service.BusinessContextResolver.Context;
import com.lavadero.api.money.web.EmployeeAdvanceDtos.CreateEmployeeAdvanceRequest;
import com.lavadero.api.payroll.service.DebtLedgerService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class EmployeeAdvanceServiceTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 10);
    private static final Long WASHER_ID = 21L;

    @Mock EmployeeAdvanceRepository advances;
    @Mock EmployeeRepository employees;
    @Mock BusinessContextResolver contextResolver;
    @Mock DebtLedgerService debtLedger;
    @Mock AuditService audit;

    @InjectMocks EmployeeAdvanceService service;

    @Test
    void should_add_to_debt_without_flag_when_advance_is_small_and_second_of_the_day() {
        givenActiveWasher();
        when(advances.countByEmployeeIdAndAdvanceDate(WASHER_ID, TODAY)).thenReturn(2L);

        EmployeeAdvance saved = service.create(advance("499.99"));

        verify(debtLedger).recordAdvance(saved);
        verify(audit).record(eq("ADVANCE_CREATED"), eq("EMPLOYEE_ADVANCE"), any(), any(), anyString());
        verify(audit, never()).recordFlagged(anyString(), anyString(), any(), any(), any());
    }

    @Test
    void should_flag_when_advance_is_exactly_500() {
        givenActiveWasher();
        when(advances.countByEmployeeIdAndAdvanceDate(WASHER_ID, TODAY)).thenReturn(1L);

        service.create(advance("500.00"));

        verify(audit).recordFlagged(eq("EMPLOYEE_ADVANCE_FLAGGED"), eq("EMPLOYEE_ADVANCE"), any(),
                eq("Anticipo grande: $500.00"), anyString());
    }

    @Test
    void should_flag_daily_cap_when_washer_takes_a_third_advance_in_one_day() {
        givenActiveWasher();
        // The count includes the advance just saved, so 3 means this is the third one today.
        when(advances.countByEmployeeIdAndAdvanceDate(WASHER_ID, TODAY)).thenReturn(3L);

        service.create(advance("100.00"));

        verify(audit).recordFlagged(eq("EMPLOYEE_ADVANCE_FLAGGED"), eq("EMPLOYEE_ADVANCE"), any(),
                eq("Excede el límite diario de anticipos por empleado (2)"), anyString());
    }

    @Test
    void should_refuse_and_create_no_debt_when_employee_is_inactive() {
        Employee former = mock(Employee.class);
        when(former.isActive()).thenReturn(false);
        when(employees.findById(WASHER_ID)).thenReturn(Optional.of(former));

        assertThatThrownBy(() -> service.create(advance("100.00")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Employee must be active");

        verifyNoInteractions(advances, debtLedger, audit);
    }

    private void givenActiveWasher() {
        Employee washer = mock(Employee.class);
        when(washer.getId()).thenReturn(WASHER_ID);
        when(washer.isActive()).thenReturn(true);
        when(employees.findById(WASHER_ID)).thenReturn(Optional.of(washer));
        when(contextResolver.resolve(null, null, TODAY)).thenReturn(new Context(null, null, TODAY));
        when(advances.save(any(EmployeeAdvance.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private static CreateEmployeeAdvanceRequest advance(String amount) {
        return new CreateEmployeeAdvanceRequest(null, null, WASHER_ID, TODAY, new BigDecimal(amount), "Prestamo");
    }
}
