-- AlterTable
ALTER TABLE `app_settings`
ADD COLUMN `products_manager_password_hash` VARCHAR(255) NULL,
ADD COLUMN `profit_report_password_hash` VARCHAR(255) NULL;
