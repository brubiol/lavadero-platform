package com.lavadero.api.money.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.lavadero.api.audit.service.AuditService;
import com.lavadero.api.money.domain.Expense;
import com.lavadero.api.money.domain.ExpenseCategory;
import com.lavadero.api.money.repository.ExpenseRepository;
import com.lavadero.api.money.service.BusinessContextResolver.Context;
import com.lavadero.api.money.web.ExpenseDtos.CreateExpenseRequest;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class ExpenseServiceTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 10);

    @Mock ExpenseRepository expenses;
    @Mock BusinessContextResolver contextResolver;
    @Mock AuditService audit;

    @InjectMocks ExpenseService service;

    @BeforeEach
    void setUp() {
        when(contextResolver.resolve(null, null, TODAY)).thenReturn(new Context(null, null, TODAY));
        when(expenses.save(any(Expense.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void should_record_without_flag_when_expense_is_just_under_3000() {
        Expense saved = service.create(expense("2999.99"));

        assertThat(saved.getAmount()).isEqualByComparingTo("2999.99");
        verify(audit).record(eq("EXPENSE_CREATED"), eq("EXPENSE"), any(), any(), anyString());
        verify(audit, never()).recordFlagged(anyString(), anyString(), any(), any(), any());
    }

    @Test
    void should_flag_for_owner_review_when_expense_is_exactly_3000() {
        service.create(expense("3000.00"));

        verify(audit).recordFlagged(eq("EXPENSE_CREATED"), eq("EXPENSE"), any(), contains("Gasto alto"), anyString());
        verify(audit, never()).record(anyString(), anyString(), any(), any(), any());
    }

    private static CreateExpenseRequest expense(String amount) {
        return new CreateExpenseRequest(null, null, TODAY, ExpenseCategory.MATERIAL, new BigDecimal(amount), "Shampoo");
    }
}
