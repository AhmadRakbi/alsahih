-- CreateTable
CREATE TABLE "app_settings" (
    "id" UUID NOT NULL,
    "singleton_key" VARCHAR(50) NOT NULL DEFAULT 'default',
    "app_name" VARCHAR(150) NOT NULL DEFAULT 'نظام المحاسبة والتوزيع',
    "app_tagline" VARCHAR(255),
    "logo_url" VARCHAR(500),
    "support_phone" VARCHAR(50),
    "support_email" VARCHAR(150),
    "address" TEXT,
    "base_currency" VARCHAR(10) NOT NULL DEFAULT 'SYP',
    "enabled_currencies" TEXT[] DEFAULT ARRAY['SYP', 'USD', 'EUR', 'TRY']::TEXT[],
    "usd_to_syp_rate" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "eur_to_syp_rate" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "try_to_syp_rate" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "timezone" VARCHAR(100) NOT NULL DEFAULT 'Asia/Damascus',
    "date_format" VARCHAR(50) NOT NULL DEFAULT 'dd/MM/yyyy',
    "invoice_footer" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "app_settings_singleton_key_key" ON "app_settings"("singleton_key");
