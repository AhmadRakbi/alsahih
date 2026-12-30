-- AlterTable
ALTER TABLE "app_settings"
ADD COLUMN     "sales_invoice_title" VARCHAR(120) NOT NULL DEFAULT 'فاتورة مبيعات',
ADD COLUMN     "purchase_invoice_title" VARCHAR(120) NOT NULL DEFAULT 'فاتورة شراء',
ADD COLUMN     "invoice_header_text" VARCHAR(255),
ADD COLUMN     "invoice_terms_text" TEXT,
ADD COLUMN     "invoice_signature_text" VARCHAR(255),
ADD COLUMN     "invoice_accent_color" VARCHAR(20) NOT NULL DEFAULT '#8B5E34',
ADD COLUMN     "invoice_show_logo" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "invoice_show_address" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "invoice_show_contact" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "sales_invoice_prefix" VARCHAR(20) NOT NULL DEFAULT 'SI-',
ADD COLUMN     "purchase_invoice_prefix" VARCHAR(20) NOT NULL DEFAULT 'PI-',
ADD COLUMN     "invoice_number_padding" INTEGER NOT NULL DEFAULT 3;
