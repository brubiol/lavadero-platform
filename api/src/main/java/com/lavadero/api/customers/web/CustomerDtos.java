package com.lavadero.api.customers.web;

import com.lavadero.api.customers.domain.Customer;
import com.lavadero.api.customers.domain.LoyaltyStatus;
import com.lavadero.api.customers.service.LoyaltyService.LoyaltyCard;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

public final class CustomerDtos {
    private CustomerDtos() {
    }

    public record CreateCustomerRequest(
            @NotBlank @Size(max = 120) String name,
            @Size(max = 20) String phone,
            @Size(max = 500) String notes) {
    }

    public record UpdateCustomerRequest(
            @Size(max = 120) String name,
            @Size(max = 20) String phone,
            @Size(max = 500) String notes,
            LoyaltyStatus loyaltyStatus,
            Long vehicleSizeId,
            @Size(max = 160) String vehicleDescription) {
    }

    public record AttachCustomerRequest(@NotNull Long customerId) {
    }

    public record CustomerResponse(
            Long id,
            String name,
            String phone,
            String notes,
            LoyaltyStatus loyaltyStatus,
            boolean active,
            Instant createdAt,
            Instant updatedAt,
            int loyaltyProgress,
            int loyaltyRewardsEarned,
            Long vehicleSizeId,
            String vehicleSizeName,
            String vehicleDescription,
            boolean loyaltyHalfAvailable) {
        /** Lightweight factory: loyalty fields default to an empty card. Use {@link #from(Customer, LoyaltyCard)} on the list path. */
        public static CustomerResponse from(Customer c) {
            return from(c, new LoyaltyCard(0, 0, 0, false, false));
        }

        public static CustomerResponse from(Customer c, LoyaltyCard card) {
            return new CustomerResponse(c.getId(), c.getName(), c.getPhone(), c.getNotes(),
                    c.getLoyaltyStatus(), c.isActive(), c.getCreatedAt(), c.getUpdatedAt(),
                    card.progress(), card.rewardsEarned(),
                    c.getVehicleSize() != null ? c.getVehicleSize().getId() : null,
                    c.getVehicleSize() != null ? c.getVehicleSize().getName() : null,
                    c.getVehicleDescription(),
                    card.halfAvailable());
        }
    }

    public record CustomerProfileResponse(
            Long id,
            String name,
            String phone,
            LoyaltyStatus loyaltyStatus,
            long totalVisits,
            BigDecimal totalSpentMxn,
            LocalDate lastVisitDate,
            int loyaltyProgress,
            int loyaltyRewardsEarned,
            boolean loyaltyHalfAvailable) {
    }
}
