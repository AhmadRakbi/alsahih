-- Allow sales invoices to be issued from warehouse branches directly (without vehicle/trip),
-- while preserving existing vehicle-trip flow.
ALTER TABLE "sales_invoices"
  ALTER COLUMN "distribution_trip_id" DROP NOT NULL,
  ALTER COLUMN "vehicle_id" DROP NOT NULL;

ALTER TABLE "sales_invoices"
  ADD COLUMN "storage_location_id" UUID,
  ADD COLUMN "cash_holder_id" UUID;

CREATE INDEX IF NOT EXISTS "sales_invoices_storage_location_id_idx"
  ON "sales_invoices" ("storage_location_id");

CREATE INDEX IF NOT EXISTS "sales_invoices_cash_holder_id_idx"
  ON "sales_invoices" ("cash_holder_id");
