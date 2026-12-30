-- CreateTable
CREATE TABLE IF NOT EXISTS "inventory_count_documents" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "status" "DocumentStatus" NOT NULL,
    "storage_location_id" UUID NOT NULL,
    "generated_adjustment_voucher_id" UUID,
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

    CONSTRAINT "inventory_count_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "inventory_count_lines" (
    "id" UUID NOT NULL,
    "inventory_count_document_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "system_qty" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "counted_qty" DECIMAL(18,6) NOT NULL,
    "difference_qty" DECIMAL(18,6) NOT NULL,
    "unit_cost" DECIMAL(18,6),
    "line_value" DECIMAL(18,2),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,

    CONSTRAINT "inventory_count_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "inventory_count_documents_document_no_key" ON "inventory_count_documents"("document_no");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "inventory_count_documents_storage_location_id_idx" ON "inventory_count_documents"("storage_location_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "inventory_count_documents_generated_adjustment_voucher_id_idx" ON "inventory_count_documents"("generated_adjustment_voucher_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "inventory_count_documents_status_idx" ON "inventory_count_documents"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "inventory_count_lines_product_id_idx" ON "inventory_count_lines"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "inventory_count_lines_inventory_count_document_id_line_no_key" ON "inventory_count_lines"("inventory_count_document_id", "line_no");
