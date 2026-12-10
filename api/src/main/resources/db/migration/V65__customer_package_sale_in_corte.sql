-- A package bought on a customer's profile is cash into the drawer like any other
-- package sale. It now also writes a prepaid_packages row (shift-level sale), so the
-- corte, the daily totals and the "Vendidos hoy" list count it; this links the two.
ALTER TABLE prepaid_packages ADD COLUMN customer_package_id BIGINT REFERENCES customer_packages(id);

CREATE UNIQUE INDEX uq_prepaid_packages_customer_package
  ON prepaid_packages (customer_package_id)
  WHERE customer_package_id IS NOT NULL;
