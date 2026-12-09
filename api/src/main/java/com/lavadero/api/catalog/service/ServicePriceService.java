package com.lavadero.api.catalog.service;

import com.lavadero.api.audit.service.AuditService;
import com.lavadero.api.catalog.domain.ServicePrice;
import com.lavadero.api.catalog.domain.ServiceType;
import com.lavadero.api.catalog.domain.VehicleSize;
import com.lavadero.api.catalog.repository.ServicePriceRepository;
import com.lavadero.api.catalog.web.ServicePriceDtos.CreateServicePriceRequest;
import com.lavadero.api.catalog.web.ServicePriceDtos.QuickUpdateServicePriceRequest;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ServicePriceService {
    private static final LocalDate OPEN_ENDED = LocalDate.of(9999, 12, 31);
    private static final ZoneId BUSINESS_ZONE = ZoneId.of("America/Monterrey");

    private final ServicePriceRepository servicePrices;
    private final ServiceTypeService serviceTypes;
    private final VehicleSizeService vehicleSizes;
    private final AuditService audit;

    public ServicePriceService(ServicePriceRepository servicePrices, ServiceTypeService serviceTypes,
            VehicleSizeService vehicleSizes, AuditService audit) {
        this.servicePrices = servicePrices;
        this.serviceTypes = serviceTypes;
        this.vehicleSizes = vehicleSizes;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public List<ServicePrice> list(LocalDate effectiveOn) {
        if (effectiveOn == null) {
            return servicePrices.findAllWithCatalog();
        }
        return servicePrices.findEffectiveOn(effectiveOn);
    }

    @Transactional
    public ServicePrice create(CreateServicePriceRequest request) {
        if (request.effectiveTo() != null && request.effectiveTo().isBefore(request.effectiveFrom())) {
            throw new IllegalArgumentException("effectiveTo must be on or after effectiveFrom");
        }

        String currency = request.currency() == null ? "MXN" : request.currency();
        LocalDate effectiveTo = request.effectiveTo() == null ? OPEN_ENDED : request.effectiveTo();
        if (servicePrices.existsOverlapping(request.serviceTypeId(), request.vehicleSizeId(), currency,
                request.effectiveFrom(), effectiveTo)) {
            throw new IllegalArgumentException("Service price overlaps an existing effective date range");
        }

        ServiceType serviceType = serviceTypes.get(request.serviceTypeId());
        VehicleSize vehicleSize = vehicleSizes.get(request.vehicleSizeId());
        return servicePrices.save(new ServicePrice(serviceType, vehicleSize, request.amount(), currency,
                request.effectiveFrom(), request.effectiveTo()));
    }

    // Catalog edits take effect today: the running price ends yesterday and a new row
    // starts today, so tickets already rung up keep the price they were sold at.
    // A second edit on the same day just corrects today's row.
    @Transactional
    public ServicePrice quickUpdate(QuickUpdateServicePriceRequest request) {
        String currency = request.currency() == null ? "MXN" : request.currency();
        BigDecimal amount = request.amount().setScale(2, RoundingMode.HALF_UP);
        LocalDate today = LocalDate.now(BUSINESS_ZONE);
        ServicePrice current = servicePrices.findCurrentPrices(request.serviceTypeId(), request.vehicleSizeId(),
                currency, today, PageRequest.of(0, 1)).stream().findFirst().orElse(null);

        if (current != null && current.getAmount().compareTo(amount) == 0) {
            return current;
        }
        String before = current == null ? "sin precio" : current.getAmount().toPlainString();
        ServicePrice result;
        if (current != null && current.getEffectiveFrom().equals(today)) {
            current.changeAmount(amount);
            result = current;
        } else if (current != null) {
            LocalDate originalEnd = current.getEffectiveTo();
            current.endOn(today.minusDays(1));
            result = servicePrices.save(new ServicePrice(current.getServiceType(), current.getVehicleSize(),
                    amount, currency, today, originalEnd));
        } else {
            if (servicePrices.existsOverlapping(request.serviceTypeId(), request.vehicleSizeId(), currency,
                    today, OPEN_ENDED)) {
                throw new IllegalArgumentException("A future price is already scheduled for this service and size");
            }
            ServiceType serviceType = serviceTypes.get(request.serviceTypeId());
            VehicleSize vehicleSize = vehicleSizes.get(request.vehicleSizeId());
            result = servicePrices.save(new ServicePrice(serviceType, vehicleSize, amount, currency, today, null));
        }
        audit.record("SERVICE_PRICE_CHANGED", "SERVICE_PRICE", result.getId(), null,
                result.getServiceType().getName() + " / " + result.getVehicleSize().getName()
                        + ": " + before + " -> " + amount.toPlainString() + " " + currency + " desde " + today);
        return result;
    }
}
