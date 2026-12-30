-- AlterTable
ALTER TABLE `users`
ADD COLUMN `subscription_status` ENUM('ACTIVE', 'EXPIRED', 'SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN `subscription_start_date` DATE NULL,
ADD COLUMN `subscription_end_date` DATE NULL,
ADD COLUMN `plan_type` VARCHAR(100) NULL,
ADD COLUMN `max_concurrent_sessions` INTEGER NULL;

-- CreateIndex
CREATE INDEX `users_subscription_status_idx` ON `users`(`subscription_status`);

-- CreateIndex
CREATE INDEX `users_subscription_end_date_idx` ON `users`(`subscription_end_date`);
