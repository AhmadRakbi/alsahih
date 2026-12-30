-- AlterTable
ALTER TABLE "inventory_balances"
ADD COLUMN     "low_alert_threshold" INTEGER,
ADD COLUMN     "high_alert_threshold" INTEGER;
