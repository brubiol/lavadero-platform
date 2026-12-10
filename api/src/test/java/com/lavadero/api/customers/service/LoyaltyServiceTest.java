package com.lavadero.api.customers.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.lavadero.api.customers.service.LoyaltyService.LoyaltyCard;
import com.lavadero.api.operations.domain.LoyaltyReward;
import com.lavadero.api.operations.domain.TicketStatus;
import com.lavadero.api.operations.repository.TicketRepository;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageRequest;

@ExtendWith(MockitoExtension.class)
class LoyaltyServiceTest {
    private static final Long ANA = 1L;

    @Mock TicketRepository tickets;

    @InjectMocks LoyaltyService loyalty;

    @Test
    void should_not_offer_half_price_when_customer_has_four_visits() {
        LoyaltyCard card = cardWith(4, noRewards(4));

        assertThat(card.progress()).isEqualTo(4);
        assertThat(card.halfAvailable()).isFalse();
        assertThat(card.freeAvailable()).isFalse();
    }

    @Test
    void should_offer_half_price_when_fifth_visit_and_not_used_on_this_card() {
        LoyaltyCard card = cardWith(5, noRewards(5));

        assertThat(card.halfAvailable()).isTrue();
    }

    @Test
    void should_not_offer_half_price_again_when_already_used_on_this_card() {
        List<LoyaltyReward> lastSeven = Arrays.asList(null, LoyaltyReward.HALF, null, null, null, null, null);

        LoyaltyCard card = cardWith(7, lastSeven);

        assertThat(card.halfAvailable()).isFalse();
    }

    @Test
    void should_offer_free_wash_and_count_finished_cards_when_customer_has_nineteen_visits() {
        LoyaltyCard card = cardWith(19, noRewards(9));

        assertThat(card.progress()).isEqualTo(9);
        assertThat(card.rewardsEarned()).isEqualTo(1);
        assertThat(card.freeAvailable()).isTrue();
    }

    @Test
    void should_start_a_fresh_card_without_looking_up_rewards_when_card_is_complete() {
        when(tickets.countByCustomerForLoyalty(ANA, TicketStatus.ACTIVE)).thenReturn(20L);

        LoyaltyCard card = loyalty.cardFor(ANA);

        assertThat(card.progress()).isZero();
        assertThat(card.rewardsEarned()).isEqualTo(2);
        assertThat(card.halfAvailable()).isFalse();
        verify(tickets, never()).findRecentLoyaltyRewards(any(), any(), any());
    }

    // Only the current card's visits are checked, so a half price from an earlier card does not count.
    private LoyaltyCard cardWith(long visits, List<LoyaltyReward> currentCardRewards) {
        when(tickets.countByCustomerForLoyalty(ANA, TicketStatus.ACTIVE)).thenReturn(visits);
        when(tickets.findRecentLoyaltyRewards(ANA, TicketStatus.ACTIVE, PageRequest.of(0, (int) (visits % 10))))
                .thenReturn(currentCardRewards);
        return loyalty.cardFor(ANA);
    }

    private static List<LoyaltyReward> noRewards(int count) {
        return Arrays.asList(new LoyaltyReward[count]);
    }
}
