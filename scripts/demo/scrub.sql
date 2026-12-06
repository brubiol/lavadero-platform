-- scrub.sql: DEMO INSTANCE ONLY. Never run against a real business database.
--
-- Flyway seeds the real business's history (tickets, payroll, employees, users).
-- The public demo must not show any of it, so after migrating we empty every table
-- except an allowlist of reference data that holds nothing personal. Allowlisting
-- (instead of listing what to wipe) means a table added by a future migration is
-- wiped by default.
--
-- Bootstrap users named demo-* are kept so the API stays logged-in-able.

\set ON_ERROR_STOP on
SET client_min_messages = warning;

BEGIN;

DO $$
DECLARE
    keep CONSTANT text[] := ARRAY[
        'flyway_schema_history',
        'tenants',
        'app_users',          -- filtered below, not truncated
        'vehicle_sizes',
        'service_types',
        'service_prices',
        'discounts',
        'products',
        'holiday_calendar',
        'daily_weather'
    ];
    t text;
BEGIN
    FOR t IN
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public' AND tablename <> ALL (keep)
        ORDER BY tablename
    LOOP
        EXECUTE format('TRUNCATE TABLE public.%I RESTART IDENTITY CASCADE', t);
    END LOOP;
END $$;

DELETE FROM app_users WHERE username NOT LIKE 'demo-%';

-- Fail the whole reset (and roll back) if anything personal survived.
DO $$
DECLARE
    t text;
    n bigint;
BEGIN
    IF EXISTS (SELECT 1 FROM app_users WHERE username NOT LIKE 'demo-%') THEN
        RAISE EXCEPTION 'scrub check failed: non-demo app_users remain';
    END IF;
    FOR t IN
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public'
          AND tablename NOT IN ('flyway_schema_history', 'tenants', 'app_users', 'vehicle_sizes',
                                'service_types', 'service_prices', 'discounts', 'products',
                                'holiday_calendar', 'daily_weather')
    LOOP
        EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
        IF n > 0 THEN
            RAISE EXCEPTION 'scrub check failed: % still has % rows', t, n;
        END IF;
    END LOOP;
END $$;

COMMIT;
