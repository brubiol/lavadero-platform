package com.lavadero.api.money.service;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.lavadero.api.audit.service.AuditService;
import com.lavadero.api.money.domain.Withdrawal;
import com.lavadero.api.money.repository.WithdrawalRepository;
import com.lavadero.api.money.service.BusinessContextResolver.Context;
import com.lavadero.api.money.web.WithdrawalDtos.CreateWithdrawalRequest;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class WithdrawalServiceTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 10);

    @Mock WithdrawalRepository withdrawals;
    @Mock BusinessContextResolver contextResolver;
    @Mock AuditService audit;

    @InjectMocks WithdrawalService service;

    @BeforeEach
    void setUp() {
        when(contextResolver.resolve(null, null, TODAY)).thenReturn(new Context(null, null, TODAY));
        when(withdrawals.save(any(Withdrawal.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void should_record_without_flag_when_third_withdrawal_of_the_day_is_small() {
        when(audit.countActorActionToday("WITHDRAWAL_CREATED")).thenReturn(2L);

        service.create(withdrawal("1999.99"));

        verify(audit).record(eq("WITHDRAWAL_CREATED"), eq("WITHDRAWAL"), any(), any(), anyString());
        verify(audit, never()).recordFlagged(anyString(), anyString(), any(), any(), any());
    }

    @Test
    void should_flag_large_amount_when_withdrawal_is_exactly_2000() {
        when(audit.countActorActionToday("WITHDRAWAL_CREATED")).thenReturn(0L);

        service.create(withdrawal("2000.00"));

        verify(audit).recordFlagged(eq("WITHDRAWAL_CREATED"), eq("WITHDRAWAL"), any(), eq("Monto alto: $2000.00"),
                anyString());
    }

    @Test
    void should_flag_daily_cap_when_cashier_makes_a_fourth_withdrawal() {
        when(audit.countActorActionToday("WITHDRAWAL_CREATED")).thenReturn(3L);

        service.create(withdrawal("100.00"));

        verify(audit).recordFlagged(eq("WITHDRAWAL_CREATED"), eq("WITHDRAWAL"), any(),
                eq("Excede el límite diario de retiros (3)"), anyString());
    }

    @Test
    void should_give_both_reasons_when_withdrawal_is_large_and_over_the_cap() {
        when(audit.countActorActionToday("WITHDRAWAL_CREATED")).thenReturn(5L);

        service.create(withdrawal("2500.00"));

        verify(audit).recordFlagged(eq("WITHDRAWAL_CREATED"), eq("WITHDRAWAL"), any(),
                contains("Monto alto: $2500.00 · Excede el límite diario"), anyString());
    }

    private static CreateWithdrawalRequest withdrawal(String amount) {
        return new CreateWithdrawalRequest(null, null, TODAY, new BigDecimal(amount), "Retiro a caja fuerte");
    }
}
