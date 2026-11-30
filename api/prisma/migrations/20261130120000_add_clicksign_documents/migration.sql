-- CreateTable
CREATE TABLE `core_clicksign_documents` (
    `id` VARCHAR(191) NOT NULL,
    `app_id` VARCHAR(191) NOT NULL,
    `entity` VARCHAR(32) NOT NULL,
    `entity_id` VARCHAR(64) NOT NULL,
    `envelope_key` VARCHAR(191) NULL,
    `document_key` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `core_clicksign_documents_app_id_created_at_idx`(`app_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `core_clicksign_documents` ADD CONSTRAINT `core_clicksign_documents_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `core_apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
