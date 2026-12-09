-- Records which punch-card reward a ticket redeemed, so the half-price reward
-- can be enforced once per 10-visit cycle instead of trusting the UI.
ALTER TABLE tickets ADD COLUMN loyalty_reward VARCHAR(10);
ALTER TABLE tickets ADD CONSTRAINT chk_tickets_loyalty_reward
    CHECK (loyalty_reward IS NULL OR loyalty_reward IN ('HALF', 'FREE'));
