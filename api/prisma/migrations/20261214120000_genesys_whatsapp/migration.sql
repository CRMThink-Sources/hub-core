-- AlterTable
ALTER TABLE `core_genesys_org_config`
    ADD COLUMN `whatsapp_integration_id` VARCHAR(191) NULL,
    ADD COLUMN `whatsapp_integration_name` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `core_genesys_whatsapp_dispatches` (
    `id` VARCHAR(191) NOT NULL,
    `app_id` VARCHAR(191) NOT NULL,
    `idempotency_key` VARCHAR(191) NOT NULL,
    `message_id` VARCHAR(191) NULL,
    `conversation_id` VARCHAR(191) NULL,
    `response_id` VARCHAR(191) NOT NULL,
    `template_name` VARCHAR(191) NOT NULL,
    `to_address` VARCHAR(191) NOT NULL,
    `body` TEXT NOT NULL,
    `owner_type_id` INTEGER NOT NULL,
    `owner_id` VARCHAR(191) NOT NULL,
    `bitrix_user_id` VARCHAR(191) NULL,
    `activity_id` VARCHAR(191) NULL,
    `status` VARCHAR(191) NOT NULL,
    `error_message` TEXT NULL,
    `attributes` JSON NOT NULL,
    `attributes_saved_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `core_genesys_whatsapp_dispatches_message_id_key`(`message_id`),
    INDEX `genesys_whatsapp_dispatch_owner_idx`(`app_id`, `owner_type_id`, `owner_id`),
    UNIQUE INDEX `genesys_whatsapp_dispatch_idem_unique`(`app_id`, `idempotency_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `core_genesys_whatsapp_dispatches` ADD CONSTRAINT `core_genesys_whatsapp_dispatches_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `core_apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
