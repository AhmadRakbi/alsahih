-- AlterTable
ALTER TABLE "app_settings"
ADD COLUMN     "low_stock_alert_threshold" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "high_stock_alert_threshold" INTEGER NOT NULL DEFAULT 1000,
ADD COLUMN     "stock_reminder_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "stock_reminder_start_time" VARCHAR(5) NOT NULL DEFAULT '09:00',
ADD COLUMN     "stock_reminder_interval_hours" INTEGER NOT NULL DEFAULT 4,
ADD COLUMN     "stock_reminder_max_per_day" INTEGER NOT NULL DEFAULT 3;
