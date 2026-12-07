package com.lavadero.api.operations.service;

import com.lavadero.api.operations.domain.BusinessDay;
import com.lavadero.api.operations.domain.PaymentMethod;
import com.lavadero.api.operations.domain.PrepaidPackage;
import com.lavadero.api.operations.domain.Shift;
import com.lavadero.api.operations.domain.TicketCurrency;
import com.lavadero.api.operations.repository.PrepaidPackageRepository;
import com.lavadero.api.operations.web.PrepaidPackageDtos.CreateRequest;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PrepaidPackageService {
    private final PrepaidPackageRepository packages;
    private final BusinessDayService businessDays;
    private final ShiftService shifts;

    public PrepaidPackageService(PrepaidPackageRepository packages,
            BusinessDayService businessDays, ShiftService shifts) {
        this.packages = packages;
        this.businessDays = businessDays;
        this.shifts = shifts;
    }

    @Transactional
    public PrepaidPackage create(CreateRequest request) {
        BusinessDay businessDay = businessDays.get(request.businessDayId());
        Shift shift = shifts.get(request.shiftId());
        TicketCurrency currency = request.currency() != null ? request.currency() : TicketCurrency.MXN;
        PaymentMethod paymentMethod = request.paymentMethod() != null ? request.paymentMethod() : PaymentMethod.CASH;
        Instant occurredAt = request.occurredAt() != null ? request.occurredAt() : Instant.now();
        PrepaidPackage pkg = new PrepaidPackage(businessDay, shift, request.washesIncluded(),
                request.amount(), currency, paymentMethod, request.notes(), occurredAt);
        return packages.save(pkg);
    }

    @Transactional(readOnly = true)
    public List<PrepaidPackage> list(Long businessDayId) {
        return packages.findByBusinessDayId(businessDayId);
    }
}
