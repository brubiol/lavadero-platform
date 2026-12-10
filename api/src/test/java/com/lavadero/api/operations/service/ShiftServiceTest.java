package com.lavadero.api.operations.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.lavadero.api.operations.domain.BusinessDay;
import com.lavadero.api.operations.domain.BusinessDayStatus;
import com.lavadero.api.operations.domain.Shift;
import com.lavadero.api.operations.domain.ShiftStatus;
import com.lavadero.api.operations.domain.ShiftType;
import com.lavadero.api.operations.repository.ShiftRepository;
import com.lavadero.api.operations.web.ShiftDtos.OpenShiftRequest;
import com.lavadero.api.security.CallerRoles;
import java.time.LocalDate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

@ExtendWith(MockitoExtension.class)
class ShiftServiceTest {
    private static final Long DAY_ID = 100L;

    @Mock ShiftRepository shifts;
    @Mock BusinessDayService businessDays;

    @InjectMocks ShiftService service;

    @AfterEach
    void clearLogin() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void should_open_shift_when_cashier_opens_todays_turno() {
        loginAs("ROLE_OPERADOR");
        givenDay(CallerRoles.businessToday(), BusinessDayStatus.OPEN);
        when(shifts.save(any(Shift.class))).thenAnswer(inv -> inv.getArgument(0));

        Shift opened = service.open(new OpenShiftRequest(DAY_ID, ShiftType.MATUTINO));

        assertThat(opened.getShiftType()).isEqualTo(ShiftType.MATUTINO);
        assertThat(opened.getStatus()).isEqualTo(ShiftStatus.OPEN);
    }

    @Test
    void should_deny_cashier_when_opening_a_shift_on_a_past_day() {
        loginAs("ROLE_OPERADOR");
        givenDay(CallerRoles.businessToday().minusDays(1), BusinessDayStatus.OPEN);

        assertThatThrownBy(() -> service.open(new OpenShiftRequest(DAY_ID, ShiftType.MATUTINO)))
                .isInstanceOf(AccessDeniedException.class);

        verify(shifts, never()).save(any());
    }

    @Test
    void should_let_manager_open_a_shift_on_a_past_day_when_correcting_records() {
        loginAs("ROLE_OPERADOR", "ROLE_GERENTE");
        givenDay(CallerRoles.businessToday().minusDays(3), BusinessDayStatus.OPEN);
        when(shifts.save(any(Shift.class))).thenAnswer(inv -> inv.getArgument(0));

        Shift opened = service.open(new OpenShiftRequest(DAY_ID, ShiftType.VESPERTINO));

        assertThat(opened.getShiftType()).isEqualTo(ShiftType.VESPERTINO);
    }

    @Test
    void should_refuse_second_open_shift_when_previous_corte_is_not_closed() {
        givenDay(CallerRoles.businessToday(), BusinessDayStatus.OPEN);
        when(shifts.existsByBusinessDayIdAndStatus(DAY_ID, ShiftStatus.OPEN)).thenReturn(true);

        assertThatThrownBy(() -> service.open(new OpenShiftRequest(DAY_ID, ShiftType.VESPERTINO)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Close the open shift (corte) before opening another");

        verify(shifts, never()).save(any());
    }

    @Test
    void should_refuse_same_turno_twice_when_it_already_ran_today() {
        givenDay(CallerRoles.businessToday(), BusinessDayStatus.OPEN);
        when(shifts.existsByBusinessDayIdAndStatus(DAY_ID, ShiftStatus.OPEN)).thenReturn(false);
        when(shifts.existsByBusinessDayIdAndShiftType(DAY_ID, ShiftType.MATUTINO)).thenReturn(true);

        assertThatThrownBy(() -> service.open(new OpenShiftRequest(DAY_ID, ShiftType.MATUTINO)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Shift already exists for business day and type");
    }

    @Test
    void should_refuse_shift_when_business_day_is_not_open() {
        givenDay(CallerRoles.businessToday(), BusinessDayStatus.CLOSED);

        assertThatThrownBy(() -> service.open(new OpenShiftRequest(DAY_ID, ShiftType.MATUTINO)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Business day must be OPEN to open a shift");

        verify(shifts, never()).existsByBusinessDayIdAndStatus(any(), any());
    }

    private void givenDay(LocalDate date, BusinessDayStatus status) {
        BusinessDay day = mock(BusinessDay.class);
        // lenient: a manager skips the date check, and a denied cashier never reaches the status check.
        lenient().when(day.getBusinessDate()).thenReturn(date);
        lenient().when(day.getStatus()).thenReturn(status);
        when(businessDays.get(DAY_ID)).thenReturn(day);
    }

    private static void loginAs(String... roles) {
        SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken("usuario", null, roles));
    }
}
