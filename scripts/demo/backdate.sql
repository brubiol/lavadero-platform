-- backdate.sql: DEMO INSTANCE ONLY. Runs after seed-demo.py.
--
-- The seed creates six weeks of history in about a minute, so every created_at
-- and audit timestamp says "a minute ago". Vigilancia, the audit trail and the
-- ticket view read those timestamps, so move each one back to the business day
-- it belongs to. Reynosa is UTC-6 all year; local(d, t) = (d + t + 6h) as UTC.
-- Nothing is moved past now().

\set ON_ERROR_STOP on
SET client_min_messages = warning;

BEGIN;

CREATE FUNCTION pg_temp.local_ts(d date, t time) RETURNS timestamptz
    LANGUAGE sql IMMUTABLE AS $$ SELECT ((d + t) + interval '6 hours') AT TIME ZONE 'UTC' $$;

UPDATE business_days
SET opened_at = least(pg_temp.local_ts(business_date, '07:50'), now()),
    created_at = least(pg_temp.local_ts(business_date, '07:50'), now()),
    updated_at = least(pg_temp.local_ts(business_date, '07:50'), now());

UPDATE shifts s
SET opened_at = least(pg_temp.local_ts(d.business_date,
                    CASE s.shift_type WHEN 'MATUTINO' THEN time '07:55' ELSE time '13:55' END), now()),
    closed_at = CASE WHEN s.closed_at IS NULL THEN NULL
                ELSE least(pg_temp.local_ts(d.business_date,
                    CASE s.shift_type WHEN 'MATUTINO' THEN time '14:05' ELSE time '20:10' END), now()) END
FROM business_days d
WHERE d.id = s.business_day_id
  AND d.business_date < (now() - interval '6 hours')::date;
UPDATE shifts SET created_at = opened_at, updated_at = coalesce(closed_at, opened_at)
WHERE opened_at < now() - interval '1 hour';

UPDATE cash_counts c
SET created_at = s.closed_at - interval '6 minutes', updated_at = s.closed_at - interval '6 minutes'
FROM shifts s WHERE s.id = c.shift_id AND s.closed_at IS NOT NULL;

UPDATE shift_close_summaries c
SET closed_at = s.closed_at, created_at = s.closed_at, updated_at = s.closed_at
FROM shifts s WHERE s.id = c.shift_id AND s.closed_at IS NOT NULL;

-- Captured a few minutes after the car was washed.
UPDATE tickets
SET created_at = least(occurred_at + (id % 7 + 1) * interval '1 minute', now()),
    updated_at = least(occurred_at + (id % 7 + 1) * interval '1 minute', now());

UPDATE expenses
SET created_at = least(pg_temp.local_ts(expense_date, '09:10') + (id % 180) * interval '1 minute', now()),
    updated_at = least(pg_temp.local_ts(expense_date, '09:10') + (id % 180) * interval '1 minute', now());
UPDATE withdrawals
SET created_at = least(pg_temp.local_ts(withdrawal_date, '17:30') + (id % 60) * interval '1 minute', now()),
    updated_at = least(pg_temp.local_ts(withdrawal_date, '17:30') + (id % 60) * interval '1 minute', now());
UPDATE employee_advances
SET created_at = least(pg_temp.local_ts(advance_date, '12:00') + (id % 90) * interval '1 minute', now()),
    updated_at = least(pg_temp.local_ts(advance_date, '12:00') + (id % 90) * interval '1 minute', now());
UPDATE debt_ledger
SET created_at = least(pg_temp.local_ts(entry_date, '12:00'), now()),
    updated_at = least(pg_temp.local_ts(entry_date, '12:00'), now());
UPDATE product_movements SET created_at = movement_date, updated_at = movement_date
WHERE movement_date IS NOT NULL;

UPDATE audit_events a SET occurred_at = t.created_at
FROM tickets t WHERE a.entity_type = 'TICKET' AND a.entity_id = t.id;
UPDATE audit_events a SET occurred_at = s.closed_at
FROM shifts s WHERE a.entity_type = 'SHIFT' AND a.entity_id = s.id AND s.closed_at IS NOT NULL;
UPDATE audit_events a SET occurred_at = c.created_at
FROM cash_counts c WHERE a.entity_type = 'CASH_COUNT' AND a.entity_id = c.id;
UPDATE audit_events a SET occurred_at = e.created_at
FROM expenses e WHERE a.entity_type = 'EXPENSE' AND a.entity_id = e.id;
UPDATE audit_events a SET occurred_at = w.created_at
FROM withdrawals w WHERE a.entity_type = 'WITHDRAWAL' AND a.entity_id = w.id;
UPDATE audit_events a SET occurred_at = v.created_at
FROM employee_advances v WHERE a.entity_type = 'EMPLOYEE_ADVANCE' AND a.entity_id = v.id;
-- Payroll is computed and locked the Monday after the week (Sunday-Saturday) ends.
UPDATE audit_events a SET occurred_at = least(pg_temp.local_ts(p.end_date + 2, '10:00'), now())
FROM payroll_periods p WHERE a.entity_type = 'PAYROLL_PERIOD' AND a.entity_id = p.id;
-- Staff and packages were set up before the history starts.
UPDATE audit_events SET occurred_at = (SELECT pg_temp.local_ts(min(business_date), '07:30') FROM business_days)
WHERE entity_type IN ('EMPLOYEE', 'CUSTOMER_PACKAGE');

UPDATE audit_events SET reviewed_at = least(occurred_at + interval '20 hours', now())
WHERE reviewed_at IS NOT NULL;

-- Dashboards, the AI brief and the forecast read past days from historical_daily_snapshots,
-- which only the Excel import fills (scrubbed here). Give the demo the same view of its own
-- closed days, with the same math as DailySummaryService.
INSERT INTO historical_daily_snapshots
    (snapshot_date, total_cars, revenue_mxn, expenses_mxn, resultado_mxn, source)
SELECT d.business_date, t.cars, t.revenue, coalesce(e.total, 0), t.revenue - coalesce(e.total, 0), 'DEMO'
FROM business_days d
JOIN LATERAL (
    SELECT count(*) FILTER (WHERE status <> 'VOIDED') AS cars,
           coalesce(sum(price_amount) FILTER (WHERE status <> 'VOIDED' AND NOT courtesy), 0) AS revenue
    FROM tickets WHERE business_day_id = d.id
) t ON true
LEFT JOIN (
    SELECT expense_date, sum(amount) AS total FROM expenses WHERE deleted_at IS NULL GROUP BY expense_date
) e ON e.expense_date = d.business_date
WHERE d.business_date < (now() AT TIME ZONE 'America/Monterrey')::date;

COMMIT;
