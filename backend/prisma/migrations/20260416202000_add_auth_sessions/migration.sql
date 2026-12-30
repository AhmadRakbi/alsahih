-- CreateTable
CREATE TABLE `auth_sessions` (
  `id` VARCHAR(191) NOT NULL,
  `user_id` VARCHAR(191) NOT NULL,
  `client_platform` ENUM('WEB', 'DESKTOP', 'MOBILE') NOT NULL,
  `client_name` VARCHAR(150) NULL,
  `refresh_token_hash` VARCHAR(255) NOT NULL,
  `refresh_token_id` VARCHAR(64) NOT NULL,
  `last_seen_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `expires_at` DATETIME(6) NOT NULL,
  `revoked_at` DATETIME(6) NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `created_by` VARCHAR(191) NULL,

  UNIQUE INDEX `auth_sessions_refresh_token_id_key`(`refresh_token_id`),
  INDEX `auth_sessions_user_id_revoked_at_idx`(`user_id`, `revoked_at`),
  INDEX `auth_sessions_expires_at_idx`(`expires_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `auth_sessions`
ADD CONSTRAINT `auth_sessions_user_id_fkey`
FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
ON DELETE CASCADE
ON UPDATE CASCADE;
