package com.lavadero.api.customers.service;

import com.lavadero.api.operations.domain.LoyaltyReward;
import com.lavadero.api.operations.domain.TicketStatus;
import com.lavadero.api.operations.repository.TicketRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Punch card: every 10 counted visits is one card. Half price unlocks at 5 (once per card), free at 10. */
@Service
public class LoyaltyService {
    public static final int CARD_SIZE = 10;
    public static final int HALF_AT = 5;
    public static final int FREE_AT = 9;

    private final TicketRepository tickets;

    public LoyaltyService(TicketRepository tickets) {
        this.tickets = tickets;
    }

    public record LoyaltyCard(long totalVisits, int progress, int rewardsEarned, boolean halfAvailable,
            boolean freeAvailable) {
    }

    @Transactional(readOnly = true)
    public LoyaltyCard cardFor(Long customerId) {
        long visits = tickets.countByCustomerForLoyalty(customerId, TicketStatus.ACTIVE);
        int progress = (int) (visits % CARD_SIZE);
        // The current card is exactly the last `progress` counted visits.
        boolean halfUsed = progress > 0 && tickets
                .findRecentLoyaltyRewards(customerId, TicketStatus.ACTIVE, PageRequest.of(0, progress))
                .contains(LoyaltyReward.HALF);
        return new LoyaltyCard(visits, progress, (int) (visits / CARD_SIZE),
                progress >= HALF_AT && !halfUsed, progress >= FREE_AT);
    }
}
