package com.lavadero.api.operations.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.lavadero.api.audit.service.AuditService;
import com.lavadero.api.catalog.domain.Employee;
import com.lavadero.api.catalog.domain.ServicePrice;
import com.lavadero.api.catalog.domain.ServiceType;
import com.lavadero.api.catalog.domain.VehicleSize;
import com.lavadero.api.catalog.repository.EmployeeRepository;
import com.lavadero.api.catalog.repository.ServicePriceRepository;
import com.lavadero.api.catalog.service.ServiceTypeService;
import com.lavadero.api.catalog.service.VehicleSizeService;
import com.lavadero.api.customers.domain.Customer;
import com.lavadero.api.customers.repository.CustomerPackageRepository;
import com.lavadero.api.customers.repository.CustomerRepository;
import com.lavadero.api.customers.service.LoyaltyService;
import com.lavadero.api.customers.service.LoyaltyService.LoyaltyCard;
import com.lavadero.api.operations.domain.BusinessDay;
import com.lavadero.api.operations.domain.BusinessDayStatus;
import com.lavadero.api.operations.domain.LoyaltyReward;
import com.lavadero.api.operations.domain.Shift;
import com.lavadero.api.operations.domain.ShiftStatus;
import com.lavadero.api.operations.domain.Ticket;
import com.lavadero.api.operations.domain.TicketAssignment;
import com.lavadero.api.operations.domain.TicketCurrency;
import com.lavadero.api.operations.repository.ShiftRepository;
import com.lavadero.api.operations.repository.TicketRepository;
import com.lavadero.api.operations.web.TicketDtos.CreateTicketRequest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageRequest;

@ExtendWith(MockitoExtension.class)
class TicketServiceTest {
    private static final Long DAY_ID = 100L;
    private static final Long SHIFT_ID = 1L;
    private static final Long WASH_ID = 2L;
    private static final Long SIZE_ID = 3L;
    private static final Long CUSTOMER_ID = 50L;
    private static final LocalDate DATE = LocalDate.of(2026, 12, 10);

    @Mock TicketRepository tickets;
    @Mock ShiftRepository shifts;
    @Mock EmployeeRepository employees;
    @Mock ServiceTypeService serviceTypes;
    @Mock VehicleSizeService vehicleSizes;
    @Mock BusinessDayService businessDays;
    @Mock ServicePriceRepository servicePrices;
    @Mock CustomerRepository customers;
    @Mock CustomerPackageRepository customerPackages;
    @Mock AuditService audit;
    @Mock LoyaltyService loyalty;

    @InjectMocks TicketService service;

    Shift shift;

    @BeforeEach
    void setUp() {
        BusinessDay day = mock(BusinessDay.class);
        shift = mock(Shift.class);
        ServiceType wash = mock(ServiceType.class);
        VehicleSize sedan = mock(VehicleSize.class);
        ServicePrice catalogPrice = mock(ServicePrice.class);

        // lenient: tests that fail validation early never reach these lookups.
        lenient().when(day.getId()).thenReturn(DAY_ID);
        lenient().when(day.getBusinessDate()).thenReturn(DATE);
        lenient().when(day.getStatus()).thenReturn(BusinessDayStatus.OPEN);
        lenient().when(shift.getBusinessDay()).thenReturn(day);
        lenient().when(shift.getStatus()).thenReturn(ShiftStatus.OPEN);
        lenient().when(wash.getId()).thenReturn(WASH_ID);
        lenient().when(sedan.getId()).thenReturn(SIZE_ID);
        lenient().when(catalogPrice.getAmount()).thenReturn(new BigDecimal("150.00"));

        lenient().when(businessDays.get(DAY_ID)).thenReturn(day);
        lenient().when(shifts.findById(SHIFT_ID)).thenReturn(Optional.of(shift));
        lenient().when(serviceTypes.get(WASH_ID)).thenReturn(wash);
        lenient().when(vehicleSizes.get(SIZE_ID)).thenReturn(sedan);
        lenient().when(servicePrices.findCurrentPrices(WASH_ID, SIZE_ID, "MXN", DATE, PageRequest.of(0, 1)))
                .thenReturn(List.of(catalogPrice));
        lenient().when(tickets.maxDailySeq(DAY_ID)).thenReturn(7);
        lenient().when(tickets.save(any(Ticket.class))).thenAnswer(inv -> inv.getArgument(0));
        for (long id = 11; id <= 13; id++) {
            Employee washer = mock(Employee.class);
            lenient().when(washer.isActive()).thenReturn(true);
            lenient().when(employees.findById(id)).thenReturn(Optional.of(washer));
        }
    }

    @Test
    void should_price_from_catalog_and_number_the_nota_when_client_sends_no_price() {
        Ticket ticket = service.create(request().build());

        assertThat(ticket.getPriceAmount()).isEqualByComparingTo("150.00");
        assertThat(ticket.getOriginalPriceAmount()).isEqualByComparingTo("150.00");
        assertThat(ticket.getDailySeq()).isEqualTo(8);
        assertThat(ticket.getNotaNumber()).isEqualTo("20261210-0008");
        verify(audit).record(eq("TICKET_CREATED"), eq("TICKET"), any(), any(), eq("20261210-0008"));
        verify(audit, never()).recordFlagged(anyString(), anyString(), any(), any(), any());
    }

    @Test
    void should_split_pay_so_shares_total_100_when_three_washers_share_a_car() {
        Ticket ticket = service.create(request().employees(11L, 12L, 13L).build());

        assertThat(ticket.getAssignments()).extracting(TicketAssignment::getSharePct)
                .containsExactly(new BigDecimal("33.33"), new BigDecimal("33.33"), new BigDecimal("33.34"));
    }

    @Test
    void should_apply_discount_to_catalog_price_and_keep_original_when_discount_is_small() {
        Ticket ticket = service.create(request().discount("20", "Cliente frecuente").build());

        assertThat(ticket.getPriceAmount()).isEqualByComparingTo("120.00");
        assertThat(ticket.getOriginalPriceAmount()).isEqualByComparingTo("150.00");
        verify(audit).record(eq("TICKET_DISCOUNT"), eq("TICKET"), any(), eq("20%"), any());
        verify(audit, never()).recordFlagged(anyString(), anyString(), any(), any(), any());
    }

    @Test
    void should_flag_for_owner_review_when_discount_is_30_percent_or_more() {
        service.create(request().discount("30", "Amigo del encargado").build());

        verify(audit).recordFlagged(eq("TICKET_HIGH_DISCOUNT"), eq("TICKET"), any(), contains("30%"), any());
    }

    @Test
    void should_reject_and_save_nothing_when_discount_has_no_reason() {
        assertThatThrownBy(() -> service.create(request().discount("20", null).build()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Captura el motivo del descuento.");

        verify(tickets, never()).save(any());
    }

    @Test
    void should_flag_manual_price_with_catalog_difference_when_cashier_overrides_price() {
        Ticket ticket = service.create(request().priceOverride("100").build());

        assertThat(ticket.getPriceAmount()).isEqualByComparingTo("100.00");
        verify(audit).recordFlagged(eq("TICKET_PRICE_OVERRIDE"), eq("TICKET"), any(),
                contains("diferencia $50.00"), any());
    }

    @Test
    void should_charge_nothing_and_skip_price_lookup_when_ticket_is_courtesy() {
        when(audit.countActorActionToday("TICKET_COURTESY")).thenReturn(0L);

        Ticket ticket = service.create(request().courtesy("Cliente del dueno").priceOverride("999").build());

        assertThat(ticket.getPriceAmount()).isEqualByComparingTo("0.00");
        verify(servicePrices, never()).findCurrentPrices(any(), any(), any(), any(), any());
        verify(audit).record(eq("TICKET_COURTESY"), eq("TICKET"), any(), eq("Cliente del dueno"), any());
    }

    @Test
    void should_flag_courtesy_when_cashier_reaches_daily_cap() {
        when(audit.countActorActionToday("TICKET_COURTESY")).thenReturn(5L);

        service.create(request().courtesy("Otra cortesia").build());

        verify(audit).recordFlagged(eq("TICKET_COURTESY"), eq("TICKET"), any(),
                contains("límite diario de cortesías"), any());
    }

    @Test
    void should_apply_earned_half_price_and_ignore_client_pricing_when_loyalty_reward_is_half() {
        when(loyalty.cardFor(CUSTOMER_ID)).thenReturn(new LoyaltyCard(15, 5, 1, true, false));
        when(customers.findByIdAndActiveTrue(CUSTOMER_ID)).thenReturn(Optional.of(mock(Customer.class)));

        // A tampered client sends its own discount and a $1 price; the server must use the reward's terms.
        Ticket ticket = service.create(request().customer(CUSTOMER_ID).discount("10", "x").priceOverride("1")
                .loyalty(LoyaltyReward.HALF).build());

        assertThat(ticket.getPriceAmount()).isEqualByComparingTo("75.00");
        assertThat(ticket.getDiscountPercent()).isEqualByComparingTo("50");
        assertThat(ticket.getDiscountReason()).isEqualTo("Lealtad: mitad 5/10");
        assertThat(ticket.getLoyaltyReward()).isEqualTo(LoyaltyReward.HALF);
        verify(audit, never()).recordFlagged(anyString(), anyString(), any(), any(), any());
    }

    @Test
    void should_reject_half_price_and_touch_nothing_when_card_already_used_it() {
        when(loyalty.cardFor(CUSTOMER_ID)).thenReturn(new LoyaltyCard(16, 6, 1, false, false));

        assertThatThrownBy(() -> service.create(request().customer(CUSTOMER_ID).loyalty(LoyaltyReward.HALF).build()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("ya uso su medio precio");

        verifyNoInteractions(tickets, audit);
    }

    @Test
    void should_reject_ticket_when_shift_is_already_closed() {
        when(shift.getStatus()).thenReturn(ShiftStatus.CLOSED);

        assertThatThrownBy(() -> service.create(request().build()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Shift must be OPEN");

        verify(tickets, never()).save(any());
    }

    @Test
    void should_reject_ticket_when_catalog_has_no_price_for_the_service() {
        when(servicePrices.findCurrentPrices(WASH_ID, SIZE_ID, "MXN", DATE, PageRequest.of(0, 1)))
                .thenReturn(List.of());

        assertThatThrownBy(() -> service.create(request().build()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("No active service price found for ticket");

        verify(tickets, never()).save(any());
    }

    private static RequestBuilder request() {
        return new RequestBuilder();
    }

    private static final class RequestBuilder {
        private boolean courtesy;
        private String courtesyReason;
        private BigDecimal discount;
        private String discountReason;
        private BigDecimal priceOverride;
        private List<Long> employeeIds = List.of(11L, 12L);
        private Long customerId;
        private LoyaltyReward loyaltyReward;

        RequestBuilder courtesy(String reason) {
            this.courtesy = true;
            this.courtesyReason = reason;
            return this;
        }

        RequestBuilder discount(String percent, String reason) {
            this.discount = new BigDecimal(percent);
            this.discountReason = reason;
            return this;
        }

        RequestBuilder priceOverride(String amount) {
            this.priceOverride = new BigDecimal(amount);
            return this;
        }

        RequestBuilder employees(Long... ids) {
            this.employeeIds = List.of(ids);
            return this;
        }

        RequestBuilder customer(Long id) {
            this.customerId = id;
            return this;
        }

        RequestBuilder loyalty(LoyaltyReward reward) {
            this.loyaltyReward = reward;
            return this;
        }

        CreateTicketRequest build() {
            return new CreateTicketRequest(DAY_ID, SHIFT_ID, WASH_ID, SIZE_ID, TicketCurrency.MXN, null,
                    "CHEYENNE BLANCO", courtesy, courtesyReason, discount, employeeIds, null, null,
                    priceOverride, null, null, discountReason, null, customerId, null, null, loyaltyReward);
        }
    }
}
