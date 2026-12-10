package com.lavadero.api.operations.service;

import com.lavadero.api.audit.service.AuditService;
import com.lavadero.api.customers.domain.CustomerPackage;
import com.lavadero.api.operations.domain.BusinessDay;
import com.lavadero.api.operations.domain.BusinessDayStatus;
import com.lavadero.api.operations.domain.PaymentMethod;
import com.lavadero.api.operations.domain.PrepaidPackage;
import com.lavadero.api.operations.domain.Shift;
import com.lavadero.api.operations.domain.ShiftStatus;
import com.lavadero.api.operations.domain.TicketCurrency;
import com.lavadero.api.operations.repository.BusinessDayRepository;
import com.lavadero.api.operations.repository.PrepaidPackageRepository;
import com.lavadero.api.operations.repository.ShiftRepository;
import com.lavadero.api.operations.web.PrepaidPackageDtos.CreateRequest;
import com.lavadero.api.security.CallerRoles;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PrepaidPackageService {
    private final PrepaidPackageRepository packages;
    private final BusinessDayService businessDays;
    private final ShiftService shifts;
    private final AuditService audit;
    private final BusinessDayRepository businessDayRepository;
    private final ShiftRepository shiftRepository;

    public PrepaidPackageService(PrepaidPackageRepository packages,
            BusinessDayService businessDays, ShiftService shifts, AuditService audit,
            BusinessDayRepository businessDayRepository, ShiftRepository shiftRepository) {
        this.packages = packages;
        this.businessDays = businessDays;
        this.shifts = shifts;
        this.audit = audit;
        this.businessDayRepository = businessDayRepository;
        this.shiftRepository = shiftRepository;
    }

    @Transactional
    public PrepaidPackage create(CreateRequest request) {
        BusinessDay businessDay = businessDays.get(request.businessDayId());
        Shift shift = shifts.get(request.shiftId());
        // A package sale is cash into the drawer: it must land in an open shift, or a
        // finished corte would silently change.
        validateOpenShift(businessDay, shift);
        TicketCurrency currency = request.currency() != null ? request.currency() : TicketCurrency.MXN;
        PaymentMethod paymentMethod = request.paymentMethod() != null ? request.paymentMethod() : PaymentMethod.CASH;
        Instant occurredAt = request.occurredAt() != null ? request.occurredAt() : Instant.now();
        PrepaidPackage pkg = new PrepaidPackage(businessDay, shift, request.washesIncluded(),
                request.amount(), currency, paymentMethod, request.notes(), occurredAt);
        PrepaidPackage saved = packages.save(pkg);
        audit.record("PREPAID_PACKAGE_SOLD", "PREPAID_PACKAGE", saved.getId(), request.notes(),
                saved.getWashesIncluded() + " lavados por $" + saved.getAmount().toPlainString()
                        + " " + saved.getCurrency());
        return saved;
    }

    /**
     * Records the cash side of a package bought on a customer's profile, so the corte,
     * the daily totals and the day's package list count it. Uses the given shift, or
     * else today's open shift.
     */
    @Transactional
    public PrepaidPackage recordCustomerPackageSale(CustomerPackage customerPackage, Long shiftId) {
        Shift shift = shiftId != null ? shifts.get(shiftId) : openShiftToday();
        BusinessDay businessDay = shift.getBusinessDay();
        validateOpenShift(businessDay, shift);
        PrepaidPackage sale = new PrepaidPackage(businessDay, shift, customerPackage.getWashesTotal(),
                customerPackage.getAmountPaid(), customerPackage.getCurrency(), customerPackage.getPaymentMethod(),
                saleNotes(customerPackage), customerPackage.getPurchasedAt());
        sale.linkCustomerPackage(customerPackage);
        return packages.save(sale);
    }

    private Shift openShiftToday() {
        return businessDayRepository.findByBusinessDate(CallerRoles.businessToday())
                .flatMap(day -> shiftRepository.findByBusinessDayIdOrderByShiftTypeAsc(day.getId()).stream()
                        .filter(s -> s.getStatus() == ShiftStatus.OPEN)
                        .findFirst())
                .orElseThrow(() -> new IllegalArgumentException("Open a shift before selling a package"));
    }

    private static String saleNotes(CustomerPackage p) {
        String notes = "Cliente " + p.getCustomer().getName() + " · " + p.getWashesTotal() + " lavados "
                + p.getServiceType().getName() + " / " + p.getVehicleSize().getName();
        if (p.getNotes() != null && !p.getNotes().isBlank()) {
            notes += " · " + p.getNotes().trim();
        }
        return notes.length() > 500 ? notes.substring(0, 500) : notes;
    }

    private static void validateOpenShift(BusinessDay businessDay, Shift shift) {
        if (!shift.getBusinessDay().getId().equals(businessDay.getId())) {
            throw new IllegalArgumentException("Shift does not belong to business day");
        }
        if (businessDay.getStatus() != BusinessDayStatus.OPEN) {
            throw new IllegalArgumentException("Business day must be OPEN");
        }
        if (shift.getStatus() != ShiftStatus.OPEN) {
            throw new IllegalArgumentException("Shift must be OPEN");
        }
    }

    @Transactional(readOnly = true)
    public List<PrepaidPackage> list(Long businessDayId) {
        return packages.findByBusinessDayId(businessDayId);
    }
}
