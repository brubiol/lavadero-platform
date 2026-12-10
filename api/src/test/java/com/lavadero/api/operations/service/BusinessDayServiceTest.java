package com.lavadero.api.operations.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.lavadero.api.operations.domain.BusinessDay;
import com.lavadero.api.operations.repository.BusinessDayRepository;
import com.lavadero.api.operations.web.BusinessDayDtos.OpenBusinessDayRequest;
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
class BusinessDayServiceTest {
    @Mock BusinessDayRepository businessDays;

    @InjectMocks BusinessDayService service;

    @AfterEach
    void clearLogin() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void should_open_today_when_cashier_starts_the_day() {
        loginAs("ROLE_OPERADOR");
        LocalDate today = CallerRoles.businessToday();
        when(businessDays.existsByBusinessDate(today)).thenReturn(false);
        when(businessDays.save(any(BusinessDay.class))).thenAnswer(inv -> inv.getArgument(0));

        BusinessDay opened = service.open(new OpenBusinessDayRequest(today));

        assertThat(opened.getBusinessDate()).isEqualTo(today);
    }

    @Test
    void should_deny_cashier_when_opening_tomorrow() {
        loginAs("ROLE_OPERADOR");

        assertThatThrownBy(() -> service.open(new OpenBusinessDayRequest(CallerRoles.businessToday().plusDays(1))))
                .isInstanceOf(AccessDeniedException.class);

        verifyNoInteractions(businessDays);
    }

    @Test
    void should_refuse_duplicate_when_day_already_exists() {
        loginAs("ROLE_GERENTE");
        LocalDate date = LocalDate.of(2026, 12, 1);
        when(businessDays.existsByBusinessDate(date)).thenReturn(true);

        assertThatThrownBy(() -> service.open(new OpenBusinessDayRequest(date)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Business day already exists for date");

        verify(businessDays, never()).save(any());
    }

    private static void loginAs(String... roles) {
        SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken("usuario", null, roles));
    }
}
