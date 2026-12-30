-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'LOCKED');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TripStatus" AS ENUM ('DRAFT', 'OPEN', 'IN_PROGRESS', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PARTIAL', 'PAID');

-- CreateEnum
CREATE TYPE "LocationType" AS ENUM ('WAREHOUSE', 'VEHICLE');

-- CreateEnum
CREATE TYPE "OperatorType" AS ENUM ('SALES_REP', 'DRIVER', 'MULTI_ROLE');

-- CreateEnum
CREATE TYPE "CashHolderType" AS ENUM ('CASHBOX', 'VEHICLE');

-- CreateEnum
CREATE TYPE "TransferPurpose" AS ENUM ('GENERAL_TRANSFER', 'VEHICLE_LOAD', 'RETURN_TO_WAREHOUSE');

-- CreateEnum
CREATE TYPE "SalePaymentMode" AS ENUM ('CASH', 'CREDIT', 'MIXED');

-- CreateEnum
CREATE TYPE "AllocationStatus" AS ENUM ('ALLOCATED', 'PARTIALLY_ALLOCATED', 'REVERSED');

-- CreateEnum
CREATE TYPE "AdjustmentDirection" AS ENUM ('INCREASE', 'DECREASE');

-- CreateEnum
CREATE TYPE "PaymentMethodType" AS ENUM ('CASH', 'BANK_TRANSFER', 'CHEQUE', 'OTHER');

-- CreateEnum
CREATE TYPE "ReasonType" AS ENUM ('RETURN', 'ADJUSTMENT', 'CANCELLATION', 'SETTLEMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "OpeningBalanceTargetType" AS ENUM ('INVENTORY', 'CUSTOMER', 'SUPPLIER', 'CASH', 'VEHICLE_CUSTODY');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('OPENING', 'PURCHASE_RECEIPT', 'TRANSFER_IN', 'TRANSFER_OUT', 'SALE_OUT', 'RETURN_IN', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT');

-- CreateEnum
CREATE TYPE "CustomerLedgerEntryType" AS ENUM ('OPENING', 'SALE', 'RECEIPT', 'RETURN', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "SupplierLedgerEntryType" AS ENUM ('OPENING', 'PURCHASE', 'PAYMENT', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "LedgerEntrySide" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "CashMovementType" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "CounterpartyType" AS ENUM ('CUSTOMER', 'SUPPLIER', 'OPERATOR', 'VEHICLE', 'INTERNAL', 'OTHER');

-- CreateEnum
CREATE TYPE "CustodyDimension" AS ENUM ('STOCK', 'CASH');

-- CreateEnum
CREATE TYPE "VehicleCustodyMovementType" AS ENUM ('OPENING', 'LOAD_IN', 'RETURN_OUT', 'SALE_OUT', 'CUSTOMER_RETURN_IN', 'CASH_SALE_IN', 'RECEIPT_IN', 'REFUND_OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'SETTLEMENT_OUT');

-- CreateEnum
CREATE TYPE "ApprovalActionType" AS ENUM ('CREATE', 'SUBMIT', 'APPROVE', 'CANCEL', 'REOPEN', 'REVERSE');

-- CreateEnum
CREATE TYPE "AuditActionType" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT', 'APPROVE', 'CANCEL', 'REVERSE');

-- CreateEnum
CREATE TYPE "LedgerEntryStatus" AS ENUM ('POSTED', 'REVERSED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(50) NOT NULL,
    "email" VARCHAR(150),
    "full_name" VARCHAR(150) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "status" "UserStatus" NOT NULL,
    "operator_id" UUID,
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(100) NOT NULL,
    "module_name" VARCHAR(100) NOT NULL,
    "action_name" VARCHAR(50) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assigned_by" UUID,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id","role_id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assigned_by" UUID,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "product_categories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "parent_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "symbol" VARCHAR(20),
    "precision_scale" INTEGER NOT NULL DEFAULT 2,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "sku" VARCHAR(50),
    "barcode" VARCHAR(100),
    "product_category_id" UUID,
    "base_unit_id" UUID NOT NULL,
    "default_purchase_price" DECIMAL(18,6),
    "default_sale_price" DECIMAL(18,6),
    "min_sale_price" DECIMAL(18,6),
    "allow_negative_sale" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "phone" VARCHAR(50),
    "mobile" VARCHAR(50),
    "email" VARCHAR(150),
    "address" TEXT,
    "contact_name" VARCHAR(150),
    "default_payment_term_days" INTEGER,
    "tax_no" VARCHAR(50),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "phone" VARCHAR(50),
    "mobile" VARCHAR(50),
    "email" VARCHAR(150),
    "address" TEXT,
    "contact_name" VARCHAR(150),
    "route_area_id" UUID,
    "credit_limit" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "default_payment_term_days" INTEGER,
    "allow_credit" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operators" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "operator_type" "OperatorType" NOT NULL,
    "phone" VARCHAR(50),
    "national_id" VARCHAR(50),
    "hire_date" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "operators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "storage_locations" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "location_type" "LocationType" NOT NULL,
    "allow_direct_sales" BOOLEAN NOT NULL DEFAULT false,
    "allow_negative_stock" BOOLEAN NOT NULL DEFAULT false,
    "address" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "storage_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "plate_no" VARCHAR(50),
    "storage_location_id" UUID NOT NULL,
    "cash_holder_id" UUID NOT NULL,
    "default_sales_rep_id" UUID,
    "default_driver_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_holders" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "holder_type" "CashHolderType" NOT NULL,
    "responsible_operator_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "cash_holders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_methods" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "method_type" "PaymentMethodType" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_areas" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "route_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reason_codes" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "reason_type" "ReasonType" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "reason_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_types" (
    "id" UUID NOT NULL,
    "code" VARCHAR(100) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "domain_group" VARCHAR(50) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "document_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_user_id" UUID,
    "document_type_id" UUID,
    "entity_name" VARCHAR(100) NOT NULL,
    "entity_id" UUID,
    "action_type" "AuditActionType" NOT NULL,
    "before_data" JSONB,
    "after_data" JSONB,
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opening_balance_documents" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "effective_date" DATE NOT NULL,
    "status" "DocumentStatus" NOT NULL,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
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

    CONSTRAINT "opening_balance_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opening_balance_lines" (
    "id" UUID NOT NULL,
    "opening_balance_document_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "target_type" "OpeningBalanceTargetType" NOT NULL,
    "product_id" UUID,
    "storage_location_id" UUID,
    "customer_id" UUID,
    "supplier_id" UUID,
    "cash_holder_id" UUID,
    "vehicle_id" UUID,
    "custody_dimension" "CustodyDimension",
    "signed_qty" DECIMAL(18,6),
    "signed_amount" DECIMAL(18,2),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,

    CONSTRAINT "opening_balance_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_actions" (
    "id" UUID NOT NULL,
    "document_type" VARCHAR(100) NOT NULL,
    "document_id" UUID NOT NULL,
    "action_type" "ApprovalActionType" NOT NULL,
    "from_status" VARCHAR(50),
    "to_status" VARCHAR(50),
    "action_by" UUID,
    "action_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "remarks" TEXT,

    CONSTRAINT "approval_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_attachments" (
    "id" UUID NOT NULL,
    "document_type" VARCHAR(100) NOT NULL,
    "document_id" UUID NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "file_path" VARCHAR(500) NOT NULL,
    "mime_type" VARCHAR(100),
    "file_size_bytes" INTEGER,
    "uploaded_by" UUID,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,

    CONSTRAINT "document_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "distribution_trips" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "status" "TripStatus" NOT NULL,
    "trip_date" DATE NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "source_location_id" UUID NOT NULL,
    "sales_rep_id" UUID NOT NULL,
    "driver_id" UUID,
    "route_area_id" UUID,
    "started_at" TIMESTAMPTZ(6),
    "closed_at" TIMESTAMPTZ(6),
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

    CONSTRAINT "distribution_trips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_settlements" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "status" "DocumentStatus" NOT NULL,
    "distribution_trip_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "sales_rep_id" UUID,
    "expected_cash_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "actual_cash_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "cash_difference_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "expected_stock_qty_total" DECIMAL(18,6),
    "actual_stock_qty_total" DECIMAL(18,6),
    "stock_difference_qty_total" DECIMAL(18,6),
    "difference_reason_code_id" UUID,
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

    CONSTRAINT "vehicle_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoices" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "status" "DocumentStatus" NOT NULL,
    "supplier_id" UUID NOT NULL,
    "storage_location_id" UUID NOT NULL,
    "supplier_invoice_no" VARCHAR(100),
    "due_date" DATE,
    "payment_status" "PaymentStatus" NOT NULL,
    "subtotal_amount" DECIMAL(18,2) NOT NULL,
    "discount_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(18,2) NOT NULL,
    "settled_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "outstanding_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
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

    CONSTRAINT "purchase_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoice_lines" (
    "id" UUID NOT NULL,
    "purchase_invoice_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL,
    "unit_price" DECIMAL(18,6) NOT NULL,
    "discount_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(18,2) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,

    CONSTRAINT "purchase_invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payment_vouchers" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "status" "DocumentStatus" NOT NULL,
    "supplier_id" UUID NOT NULL,
    "cash_holder_id" UUID NOT NULL,
    "payment_method_id" UUID NOT NULL,
    "reference_no" VARCHAR(100),
    "total_amount" DECIMAL(18,2) NOT NULL,
    "allocated_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "unallocated_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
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

    CONSTRAINT "supplier_payment_vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payment_allocations" (
    "id" UUID NOT NULL,
    "supplier_payment_voucher_id" UUID NOT NULL,
    "purchase_invoice_id" UUID NOT NULL,
    "allocated_amount" DECIMAL(18,2) NOT NULL,
    "allocation_status" "AllocationStatus" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "supplier_payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_vouchers" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "status" "DocumentStatus" NOT NULL,
    "transfer_purpose" "TransferPurpose" NOT NULL,
    "distribution_trip_id" UUID,
    "source_location_id" UUID NOT NULL,
    "destination_location_id" UUID NOT NULL,
    "reason_code_id" UUID,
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

    CONSTRAINT "stock_transfer_vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_lines" (
    "id" UUID NOT NULL,
    "stock_transfer_voucher_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,

    CONSTRAINT "stock_transfer_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoices" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "status" "DocumentStatus" NOT NULL,
    "distribution_trip_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "due_date" DATE,
    "payment_status" "PaymentStatus" NOT NULL,
    "payment_mode" "SalePaymentMode" NOT NULL,
    "subtotal_amount" DECIMAL(18,2) NOT NULL,
    "discount_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(18,2) NOT NULL,
    "cash_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "credit_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "settled_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "outstanding_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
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

    CONSTRAINT "sales_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoice_lines" (
    "id" UUID NOT NULL,
    "sales_invoice_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL,
    "unit_price" DECIMAL(18,6) NOT NULL,
    "discount_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(18,2) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,

    CONSTRAINT "sales_invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receipt_vouchers" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "status" "DocumentStatus" NOT NULL,
    "customer_id" UUID NOT NULL,
    "distribution_trip_id" UUID,
    "cash_holder_id" UUID NOT NULL,
    "payment_method_id" UUID NOT NULL,
    "reference_no" VARCHAR(100),
    "total_amount" DECIMAL(18,2) NOT NULL,
    "allocated_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "unallocated_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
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

    CONSTRAINT "receipt_vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receipt_allocations" (
    "id" UUID NOT NULL,
    "receipt_voucher_id" UUID NOT NULL,
    "sales_invoice_id" UUID NOT NULL,
    "allocated_amount" DECIMAL(18,2) NOT NULL,
    "allocation_status" "AllocationStatus" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "receipt_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_return_vouchers" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "status" "DocumentStatus" NOT NULL,
    "customer_id" UUID NOT NULL,
    "distribution_trip_id" UUID,
    "source_sales_invoice_id" UUID NOT NULL,
    "return_location_id" UUID NOT NULL,
    "reason_code_id" UUID,
    "total_amount" DECIMAL(18,2) NOT NULL,
    "cash_refund_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "credit_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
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

    CONSTRAINT "sales_return_vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_return_lines" (
    "id" UUID NOT NULL,
    "sales_return_voucher_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "source_sales_invoice_line_id" UUID,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL,
    "unit_price" DECIMAL(18,6) NOT NULL,
    "line_total" DECIMAL(18,2) NOT NULL,
    "reason_code_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,

    CONSTRAINT "sales_return_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_adjustment_vouchers" (
    "id" UUID NOT NULL,
    "document_no" VARCHAR(50) NOT NULL,
    "document_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "status" "DocumentStatus" NOT NULL,
    "storage_location_id" UUID NOT NULL,
    "distribution_trip_id" UUID,
    "reason_code_id" UUID NOT NULL,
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

    CONSTRAINT "stock_adjustment_vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_adjustment_lines" (
    "id" UUID NOT NULL,
    "stock_adjustment_voucher_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "adjustment_direction" "AdjustmentDirection" NOT NULL,
    "qty" DECIMAL(18,6) NOT NULL,
    "unit_cost" DECIMAL(18,6),
    "line_value" DECIMAL(18,2),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6),
    "updated_by" UUID,

    CONSTRAINT "stock_adjustment_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_ledger_entries" (
    "id" UUID NOT NULL,
    "posting_date" DATE NOT NULL,
    "source_document_type" VARCHAR(100) NOT NULL,
    "source_document_id" UUID NOT NULL,
    "source_line_id" UUID,
    "distribution_trip_id" UUID,
    "product_id" UUID NOT NULL,
    "storage_location_id" UUID NOT NULL,
    "movement_type" "StockMovementType" NOT NULL,
    "qty_in" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "qty_out" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "signed_qty" DECIMAL(18,6) NOT NULL,
    "unit_cost" DECIMAL(18,6),
    "line_value" DECIMAL(18,2),
    "entry_status" "LedgerEntryStatus" NOT NULL DEFAULT 'POSTED',
    "reversal_of_entry_id" UUID,
    "posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "stock_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_ledger_entries" (
    "id" UUID NOT NULL,
    "posting_date" DATE NOT NULL,
    "source_document_type" VARCHAR(100) NOT NULL,
    "source_document_id" UUID NOT NULL,
    "source_line_id" UUID,
    "distribution_trip_id" UUID,
    "customer_id" UUID NOT NULL,
    "target_sales_invoice_id" UUID,
    "entry_type" "CustomerLedgerEntryType" NOT NULL,
    "entry_side" "LedgerEntrySide" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency_code" VARCHAR(3) NOT NULL DEFAULT 'SYP',
    "due_date" DATE,
    "entry_status" "LedgerEntryStatus" NOT NULL DEFAULT 'POSTED',
    "reversal_of_entry_id" UUID,
    "posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "customer_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_ledger_entries" (
    "id" UUID NOT NULL,
    "posting_date" DATE NOT NULL,
    "source_document_type" VARCHAR(100) NOT NULL,
    "source_document_id" UUID NOT NULL,
    "source_line_id" UUID,
    "supplier_id" UUID NOT NULL,
    "target_purchase_invoice_id" UUID,
    "entry_type" "SupplierLedgerEntryType" NOT NULL,
    "entry_side" "LedgerEntrySide" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency_code" VARCHAR(3) NOT NULL DEFAULT 'SYP',
    "due_date" DATE,
    "entry_status" "LedgerEntryStatus" NOT NULL DEFAULT 'POSTED',
    "reversal_of_entry_id" UUID,
    "posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "supplier_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_ledger_entries" (
    "id" UUID NOT NULL,
    "posting_date" DATE NOT NULL,
    "source_document_type" VARCHAR(100) NOT NULL,
    "source_document_id" UUID NOT NULL,
    "source_line_id" UUID,
    "distribution_trip_id" UUID,
    "cash_holder_id" UUID NOT NULL,
    "counterparty_type" "CounterpartyType" NOT NULL,
    "counterparty_id" UUID,
    "payment_method_id" UUID,
    "movement_type" "CashMovementType" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "signed_amount" DECIMAL(18,2) NOT NULL,
    "entry_status" "LedgerEntryStatus" NOT NULL DEFAULT 'POSTED',
    "reversal_of_entry_id" UUID,
    "posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "cash_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_custody_ledger_entries" (
    "id" UUID NOT NULL,
    "posting_date" DATE NOT NULL,
    "source_document_type" VARCHAR(100) NOT NULL,
    "source_document_id" UUID NOT NULL,
    "source_line_id" UUID,
    "distribution_trip_id" UUID,
    "vehicle_id" UUID NOT NULL,
    "custody_dimension" "CustodyDimension" NOT NULL,
    "product_id" UUID,
    "movement_type" "VehicleCustodyMovementType" NOT NULL,
    "qty_in" DECIMAL(18,6) DEFAULT 0,
    "qty_out" DECIMAL(18,6) DEFAULT 0,
    "signed_qty" DECIMAL(18,6),
    "amount_in" DECIMAL(18,2) DEFAULT 0,
    "amount_out" DECIMAL(18,2) DEFAULT 0,
    "signed_amount" DECIMAL(18,2),
    "entry_status" "LedgerEntryStatus" NOT NULL DEFAULT 'POSTED',
    "reversal_of_entry_id" UUID,
    "posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "vehicle_custody_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_balances" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "storage_location_id" UUID NOT NULL,
    "qty_on_hand" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "last_posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_balances" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "outstanding_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "last_posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_balances" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "outstanding_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "last_posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "supplier_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_balances" (
    "id" UUID NOT NULL,
    "cash_holder_id" UUID NOT NULL,
    "current_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "last_posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "cash_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_custody_balances" (
    "id" UUID NOT NULL,
    "distribution_trip_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "custody_dimension" "CustodyDimension" NOT NULL,
    "product_id" UUID,
    "qty_balance" DECIMAL(18,6),
    "amount_balance" DECIMAL(18,2),
    "last_posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "vehicle_custody_balances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_operator_id_key" ON "users"("operator_id");

-- CreateIndex
CREATE INDEX "users_status_idx" ON "users"("status");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE INDEX "roles_is_active_idx" ON "roles"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE INDEX "permissions_module_name_idx" ON "permissions"("module_name");

-- CreateIndex
CREATE INDEX "permissions_is_active_idx" ON "permissions"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_module_name_action_name_key" ON "permissions"("module_name", "action_name");

-- CreateIndex
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");

-- CreateIndex
CREATE INDEX "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_categories_code_key" ON "product_categories"("code");

-- CreateIndex
CREATE INDEX "product_categories_parent_id_idx" ON "product_categories"("parent_id");

-- CreateIndex
CREATE INDEX "product_categories_is_active_idx" ON "product_categories"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "units_code_key" ON "units"("code");

-- CreateIndex
CREATE INDEX "units_is_active_idx" ON "units"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "products_code_key" ON "products"("code");

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "products_barcode_key" ON "products"("barcode");

-- CreateIndex
CREATE INDEX "products_product_category_id_idx" ON "products"("product_category_id");

-- CreateIndex
CREATE INDEX "products_base_unit_id_idx" ON "products"("base_unit_id");

-- CreateIndex
CREATE INDEX "products_is_active_idx" ON "products"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_code_key" ON "suppliers"("code");

-- CreateIndex
CREATE INDEX "suppliers_is_active_idx" ON "suppliers"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "customers_code_key" ON "customers"("code");

-- CreateIndex
CREATE INDEX "customers_route_area_id_idx" ON "customers"("route_area_id");

-- CreateIndex
CREATE INDEX "customers_is_active_idx" ON "customers"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "operators_code_key" ON "operators"("code");

-- CreateIndex
CREATE UNIQUE INDEX "operators_national_id_key" ON "operators"("national_id");

-- CreateIndex
CREATE INDEX "operators_operator_type_idx" ON "operators"("operator_type");

-- CreateIndex
CREATE INDEX "operators_is_active_idx" ON "operators"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "storage_locations_code_key" ON "storage_locations"("code");

-- CreateIndex
CREATE INDEX "storage_locations_location_type_idx" ON "storage_locations"("location_type");

-- CreateIndex
CREATE INDEX "storage_locations_is_active_idx" ON "storage_locations"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_code_key" ON "vehicles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_plate_no_key" ON "vehicles"("plate_no");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_storage_location_id_key" ON "vehicles"("storage_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_cash_holder_id_key" ON "vehicles"("cash_holder_id");

-- CreateIndex
CREATE INDEX "vehicles_default_sales_rep_id_idx" ON "vehicles"("default_sales_rep_id");

-- CreateIndex
CREATE INDEX "vehicles_default_driver_id_idx" ON "vehicles"("default_driver_id");

-- CreateIndex
CREATE INDEX "vehicles_is_active_idx" ON "vehicles"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "cash_holders_code_key" ON "cash_holders"("code");

-- CreateIndex
CREATE INDEX "cash_holders_holder_type_idx" ON "cash_holders"("holder_type");

-- CreateIndex
CREATE INDEX "cash_holders_responsible_operator_id_idx" ON "cash_holders"("responsible_operator_id");

-- CreateIndex
CREATE INDEX "cash_holders_is_active_idx" ON "cash_holders"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "payment_methods_code_key" ON "payment_methods"("code");

-- CreateIndex
CREATE INDEX "payment_methods_method_type_idx" ON "payment_methods"("method_type");

-- CreateIndex
CREATE INDEX "payment_methods_is_active_idx" ON "payment_methods"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "route_areas_code_key" ON "route_areas"("code");

-- CreateIndex
CREATE INDEX "route_areas_is_active_idx" ON "route_areas"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "reason_codes_code_key" ON "reason_codes"("code");

-- CreateIndex
CREATE INDEX "reason_codes_reason_type_idx" ON "reason_codes"("reason_type");

-- CreateIndex
CREATE INDEX "reason_codes_is_active_idx" ON "reason_codes"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "document_types_code_key" ON "document_types"("code");

-- CreateIndex
CREATE INDEX "document_types_domain_group_idx" ON "document_types"("domain_group");

-- CreateIndex
CREATE INDEX "document_types_is_active_idx" ON "document_types"("is_active");

-- CreateIndex
CREATE INDEX "audit_logs_entity_name_entity_id_idx" ON "audit_logs"("entity_name", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_idx" ON "audit_logs"("actor_user_id");

-- CreateIndex
CREATE INDEX "audit_logs_document_type_id_idx" ON "audit_logs"("document_type_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "opening_balance_documents_document_no_key" ON "opening_balance_documents"("document_no");

-- CreateIndex
CREATE INDEX "opening_balance_documents_status_idx" ON "opening_balance_documents"("status");

-- CreateIndex
CREATE INDEX "opening_balance_lines_target_type_idx" ON "opening_balance_lines"("target_type");

-- CreateIndex
CREATE UNIQUE INDEX "opening_balance_lines_opening_balance_document_id_line_no_key" ON "opening_balance_lines"("opening_balance_document_id", "line_no");

-- CreateIndex
CREATE INDEX "approval_actions_document_type_document_id_idx" ON "approval_actions"("document_type", "document_id");

-- CreateIndex
CREATE INDEX "approval_actions_action_by_idx" ON "approval_actions"("action_by");

-- CreateIndex
CREATE INDEX "document_attachments_document_type_document_id_idx" ON "document_attachments"("document_type", "document_id");

-- CreateIndex
CREATE INDEX "document_attachments_uploaded_by_idx" ON "document_attachments"("uploaded_by");

-- CreateIndex
CREATE UNIQUE INDEX "distribution_trips_document_no_key" ON "distribution_trips"("document_no");

-- CreateIndex
CREATE INDEX "distribution_trips_trip_date_idx" ON "distribution_trips"("trip_date");

-- CreateIndex
CREATE INDEX "distribution_trips_vehicle_id_idx" ON "distribution_trips"("vehicle_id");

-- CreateIndex
CREATE INDEX "distribution_trips_sales_rep_id_idx" ON "distribution_trips"("sales_rep_id");

-- CreateIndex
CREATE INDEX "distribution_trips_status_idx" ON "distribution_trips"("status");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_settlements_document_no_key" ON "vehicle_settlements"("document_no");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_settlements_distribution_trip_id_key" ON "vehicle_settlements"("distribution_trip_id");

-- CreateIndex
CREATE INDEX "vehicle_settlements_vehicle_id_idx" ON "vehicle_settlements"("vehicle_id");

-- CreateIndex
CREATE INDEX "vehicle_settlements_status_idx" ON "vehicle_settlements"("status");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_document_no_key" ON "purchase_invoices"("document_no");

-- CreateIndex
CREATE INDEX "purchase_invoices_supplier_id_idx" ON "purchase_invoices"("supplier_id");

-- CreateIndex
CREATE INDEX "purchase_invoices_storage_location_id_idx" ON "purchase_invoices"("storage_location_id");

-- CreateIndex
CREATE INDEX "purchase_invoices_payment_status_idx" ON "purchase_invoices"("payment_status");

-- CreateIndex
CREATE INDEX "purchase_invoices_status_idx" ON "purchase_invoices"("status");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_supplier_id_supplier_invoice_no_key" ON "purchase_invoices"("supplier_id", "supplier_invoice_no");

-- CreateIndex
CREATE INDEX "purchase_invoice_lines_product_id_idx" ON "purchase_invoice_lines"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoice_lines_purchase_invoice_id_line_no_key" ON "purchase_invoice_lines"("purchase_invoice_id", "line_no");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payment_vouchers_document_no_key" ON "supplier_payment_vouchers"("document_no");

-- CreateIndex
CREATE INDEX "supplier_payment_vouchers_supplier_id_idx" ON "supplier_payment_vouchers"("supplier_id");

-- CreateIndex
CREATE INDEX "supplier_payment_vouchers_cash_holder_id_idx" ON "supplier_payment_vouchers"("cash_holder_id");

-- CreateIndex
CREATE INDEX "supplier_payment_vouchers_status_idx" ON "supplier_payment_vouchers"("status");

-- CreateIndex
CREATE INDEX "supplier_payment_allocations_purchase_invoice_id_idx" ON "supplier_payment_allocations"("purchase_invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payment_allocations_supplier_payment_voucher_id_pu_key" ON "supplier_payment_allocations"("supplier_payment_voucher_id", "purchase_invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_vouchers_document_no_key" ON "stock_transfer_vouchers"("document_no");

-- CreateIndex
CREATE INDEX "stock_transfer_vouchers_distribution_trip_id_idx" ON "stock_transfer_vouchers"("distribution_trip_id");

-- CreateIndex
CREATE INDEX "stock_transfer_vouchers_source_location_id_idx" ON "stock_transfer_vouchers"("source_location_id");

-- CreateIndex
CREATE INDEX "stock_transfer_vouchers_destination_location_id_idx" ON "stock_transfer_vouchers"("destination_location_id");

-- CreateIndex
CREATE INDEX "stock_transfer_vouchers_status_idx" ON "stock_transfer_vouchers"("status");

-- CreateIndex
CREATE INDEX "stock_transfer_lines_product_id_idx" ON "stock_transfer_lines"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_lines_stock_transfer_voucher_id_line_no_key" ON "stock_transfer_lines"("stock_transfer_voucher_id", "line_no");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_document_no_key" ON "sales_invoices"("document_no");

-- CreateIndex
CREATE INDEX "sales_invoices_distribution_trip_id_idx" ON "sales_invoices"("distribution_trip_id");

-- CreateIndex
CREATE INDEX "sales_invoices_vehicle_id_idx" ON "sales_invoices"("vehicle_id");

-- CreateIndex
CREATE INDEX "sales_invoices_customer_id_idx" ON "sales_invoices"("customer_id");

-- CreateIndex
CREATE INDEX "sales_invoices_payment_status_idx" ON "sales_invoices"("payment_status");

-- CreateIndex
CREATE INDEX "sales_invoices_status_idx" ON "sales_invoices"("status");

-- CreateIndex
CREATE INDEX "sales_invoice_lines_product_id_idx" ON "sales_invoice_lines"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoice_lines_sales_invoice_id_line_no_key" ON "sales_invoice_lines"("sales_invoice_id", "line_no");

-- CreateIndex
CREATE UNIQUE INDEX "receipt_vouchers_document_no_key" ON "receipt_vouchers"("document_no");

-- CreateIndex
CREATE INDEX "receipt_vouchers_customer_id_idx" ON "receipt_vouchers"("customer_id");

-- CreateIndex
CREATE INDEX "receipt_vouchers_distribution_trip_id_idx" ON "receipt_vouchers"("distribution_trip_id");

-- CreateIndex
CREATE INDEX "receipt_vouchers_cash_holder_id_idx" ON "receipt_vouchers"("cash_holder_id");

-- CreateIndex
CREATE INDEX "receipt_vouchers_status_idx" ON "receipt_vouchers"("status");

-- CreateIndex
CREATE INDEX "receipt_allocations_sales_invoice_id_idx" ON "receipt_allocations"("sales_invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "receipt_allocations_receipt_voucher_id_sales_invoice_id_key" ON "receipt_allocations"("receipt_voucher_id", "sales_invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_return_vouchers_document_no_key" ON "sales_return_vouchers"("document_no");

-- CreateIndex
CREATE INDEX "sales_return_vouchers_customer_id_idx" ON "sales_return_vouchers"("customer_id");

-- CreateIndex
CREATE INDEX "sales_return_vouchers_distribution_trip_id_idx" ON "sales_return_vouchers"("distribution_trip_id");

-- CreateIndex
CREATE INDEX "sales_return_vouchers_source_sales_invoice_id_idx" ON "sales_return_vouchers"("source_sales_invoice_id");

-- CreateIndex
CREATE INDEX "sales_return_vouchers_return_location_id_idx" ON "sales_return_vouchers"("return_location_id");

-- CreateIndex
CREATE INDEX "sales_return_vouchers_status_idx" ON "sales_return_vouchers"("status");

-- CreateIndex
CREATE INDEX "sales_return_lines_product_id_idx" ON "sales_return_lines"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_return_lines_sales_return_voucher_id_line_no_key" ON "sales_return_lines"("sales_return_voucher_id", "line_no");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustment_vouchers_document_no_key" ON "stock_adjustment_vouchers"("document_no");

-- CreateIndex
CREATE INDEX "stock_adjustment_vouchers_storage_location_id_idx" ON "stock_adjustment_vouchers"("storage_location_id");

-- CreateIndex
CREATE INDEX "stock_adjustment_vouchers_distribution_trip_id_idx" ON "stock_adjustment_vouchers"("distribution_trip_id");

-- CreateIndex
CREATE INDEX "stock_adjustment_vouchers_status_idx" ON "stock_adjustment_vouchers"("status");

-- CreateIndex
CREATE INDEX "stock_adjustment_lines_product_id_idx" ON "stock_adjustment_lines"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustment_lines_stock_adjustment_voucher_id_line_no_key" ON "stock_adjustment_lines"("stock_adjustment_voucher_id", "line_no");

-- CreateIndex
CREATE INDEX "stock_ledger_entries_product_id_storage_location_id_posting_idx" ON "stock_ledger_entries"("product_id", "storage_location_id", "posting_date");

-- CreateIndex
CREATE INDEX "stock_ledger_entries_source_document_type_source_document_i_idx" ON "stock_ledger_entries"("source_document_type", "source_document_id");

-- CreateIndex
CREATE INDEX "stock_ledger_entries_distribution_trip_id_idx" ON "stock_ledger_entries"("distribution_trip_id");

-- CreateIndex
CREATE INDEX "stock_ledger_entries_entry_status_idx" ON "stock_ledger_entries"("entry_status");

-- CreateIndex
CREATE INDEX "customer_ledger_entries_customer_id_posting_date_idx" ON "customer_ledger_entries"("customer_id", "posting_date");

-- CreateIndex
CREATE INDEX "customer_ledger_entries_target_sales_invoice_id_idx" ON "customer_ledger_entries"("target_sales_invoice_id");

-- CreateIndex
CREATE INDEX "customer_ledger_entries_source_document_type_source_documen_idx" ON "customer_ledger_entries"("source_document_type", "source_document_id");

-- CreateIndex
CREATE INDEX "customer_ledger_entries_entry_status_idx" ON "customer_ledger_entries"("entry_status");

-- CreateIndex
CREATE INDEX "supplier_ledger_entries_supplier_id_posting_date_idx" ON "supplier_ledger_entries"("supplier_id", "posting_date");

-- CreateIndex
CREATE INDEX "supplier_ledger_entries_target_purchase_invoice_id_idx" ON "supplier_ledger_entries"("target_purchase_invoice_id");

-- CreateIndex
CREATE INDEX "supplier_ledger_entries_source_document_type_source_documen_idx" ON "supplier_ledger_entries"("source_document_type", "source_document_id");

-- CreateIndex
CREATE INDEX "supplier_ledger_entries_entry_status_idx" ON "supplier_ledger_entries"("entry_status");

-- CreateIndex
CREATE INDEX "cash_ledger_entries_cash_holder_id_posting_date_idx" ON "cash_ledger_entries"("cash_holder_id", "posting_date");

-- CreateIndex
CREATE INDEX "cash_ledger_entries_source_document_type_source_document_id_idx" ON "cash_ledger_entries"("source_document_type", "source_document_id");

-- CreateIndex
CREATE INDEX "cash_ledger_entries_distribution_trip_id_idx" ON "cash_ledger_entries"("distribution_trip_id");

-- CreateIndex
CREATE INDEX "cash_ledger_entries_entry_status_idx" ON "cash_ledger_entries"("entry_status");

-- CreateIndex
CREATE INDEX "vehicle_custody_ledger_entries_vehicle_id_distribution_trip_idx" ON "vehicle_custody_ledger_entries"("vehicle_id", "distribution_trip_id", "custody_dimension", "posting_date");

-- CreateIndex
CREATE INDEX "vehicle_custody_ledger_entries_vehicle_id_product_id_postin_idx" ON "vehicle_custody_ledger_entries"("vehicle_id", "product_id", "posting_date");

-- CreateIndex
CREATE INDEX "vehicle_custody_ledger_entries_source_document_type_source__idx" ON "vehicle_custody_ledger_entries"("source_document_type", "source_document_id");

-- CreateIndex
CREATE INDEX "vehicle_custody_ledger_entries_entry_status_idx" ON "vehicle_custody_ledger_entries"("entry_status");

-- CreateIndex
CREATE INDEX "inventory_balances_storage_location_id_idx" ON "inventory_balances"("storage_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_balances_product_id_storage_location_id_key" ON "inventory_balances"("product_id", "storage_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_balances_customer_id_key" ON "customer_balances"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_balances_supplier_id_key" ON "supplier_balances"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "cash_balances_cash_holder_id_key" ON "cash_balances"("cash_holder_id");

-- CreateIndex
CREATE INDEX "vehicle_custody_balances_vehicle_id_idx" ON "vehicle_custody_balances"("vehicle_id");

-- CreateIndex
CREATE INDEX "vehicle_custody_balances_distribution_trip_id_idx" ON "vehicle_custody_balances"("distribution_trip_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_custody_balances_distribution_trip_id_vehicle_id_cu_key" ON "vehicle_custody_balances"("distribution_trip_id", "vehicle_id", "custody_dimension", "product_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "product_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_product_category_id_fkey" FOREIGN KEY ("product_category_id") REFERENCES "product_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_base_unit_id_fkey" FOREIGN KEY ("base_unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_route_area_id_fkey" FOREIGN KEY ("route_area_id") REFERENCES "route_areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_storage_location_id_fkey" FOREIGN KEY ("storage_location_id") REFERENCES "storage_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_cash_holder_id_fkey" FOREIGN KEY ("cash_holder_id") REFERENCES "cash_holders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_default_sales_rep_id_fkey" FOREIGN KEY ("default_sales_rep_id") REFERENCES "operators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_default_driver_id_fkey" FOREIGN KEY ("default_driver_id") REFERENCES "operators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_holders" ADD CONSTRAINT "cash_holders_responsible_operator_id_fkey" FOREIGN KEY ("responsible_operator_id") REFERENCES "operators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_document_type_id_fkey" FOREIGN KEY ("document_type_id") REFERENCES "document_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;
