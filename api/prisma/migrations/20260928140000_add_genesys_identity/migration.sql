-- CreateTable
CREATE TABLE `core_genesys_identity_sources` (
    `id` VARCHAR(191) NOT NULL,
    `app_id` VARCHAR(191) NOT NULL,
    `kind` ENUM('REQUISITE', 'USERFIELD') NOT NULL,
    `preset_id` INTEGER NULL,
    `field_code` VARCHAR(191) NOT NULL,
    `entity_type_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `genesys_identity_source_app_idx`(`app_id`),
    UNIQUE INDEX `genesys_identity_source_unique`(`app_id`, `kind`, `preset_id`, `field_code`, `entity_type_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `core_genesys_identity_index` (
    `id` VARCHAR(191) NOT NULL,
    `app_id` VARCHAR(191) NOT NULL,
    `doc_normalized` VARCHAR(191) NOT NULL,
    `doc_type` ENUM('CPF', 'CNPJ') NOT NULL,
    `entity_type_id` INTEGER NOT NULL,
    `entity_id` VARCHAR(191) NOT NULL,
    `display_name` VARCHAR(191) NOT NULL,
    `source` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `genesys_identity_index_doc_idx`(`app_id`, `doc_normalized`),
    UNIQUE INDEX `genesys_identity_index_unique`(`app_id`, `doc_normalized`, `entity_type_id`, `entity_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `core_genesys_identity_sources` ADD CONSTRAINT `genesys_identity_source_app_fk` FOREIGN KEY (`app_id`) REFERENCES `core_apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_genesys_identity_index` ADD CONSTRAINT `genesys_identity_index_app_fk` FOREIGN KEY (`app_id`) REFERENCES `core_apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
