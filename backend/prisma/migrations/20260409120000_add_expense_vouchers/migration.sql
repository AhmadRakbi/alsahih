-- CreateTable
CREATE TABLE IF NOT EXISTS "expense_vouchers" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "status" "DocumentStatus" NOT NULL,
    "cash_holder_id" UUID NOT NULL,
    "payment_method_id" UUID NOT NULL,
    "reference_no" VARCHAR(100),
    "beneficiary_name" VARCHAR(150),
    "expense_category" VARCHAR(100),
    "total_amount" DECIMAL(18,2) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "submitted_at" TIMESTAMPTZ(6),
    "submitted_by" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "approved_by" UUID,
    "cancelled_at" TIMESTAMPTZ(6),
    "cancelled_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "expense_vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "expense_vouchers_document_no_key" ON "expense_vouchers"("document_no");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "expense_vouchers_cash_holder_id_idx" ON "expense_vouchers"("cash_holder_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "expense_vouchers_payment_method_id_idx" ON "expense_vouchers"("payment_method_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "expense_vouchers_status_idx" ON "expense_vouchers"("status");
