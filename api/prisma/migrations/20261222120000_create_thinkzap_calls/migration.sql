-- Ligacoes de voz das linhas Z-API. Tabela nova, sem backfill: pode subir antes do
-- deploy da aplicacao.

-- CreateTable
CREATE TABLE `thinkzap_calls` (
    `id` VARCHAR(191) NOT NULL,
    `app_id` VARCHAR(191) NOT NULL,
    `subscription_item_id` VARCHAR(191) NOT NULL,
    `zapi_instance_id` VARCHAR(191) NOT NULL,
    `zapi_call_id` VARCHAR(191) NULL,
    `bitrix_call_id` VARCHAR(191) NULL,
    `bitrix_user_id` VARCHAR(191) NULL,
    `direction` ENUM('INBOUND', 'OUTBOUND') NOT NULL,
    `phone` VARCHAR(191) NOT NULL,
    `active_at` DATETIME(3) NULL,
    `ended_at` DATETIME(3) NULL,
    `finished_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `thinkzap_calls_bitrix_call_id_key`(`bitrix_call_id`),
    UNIQUE INDEX `thinkzap_calls_zapi_instance_id_zapi_call_id_key`(`zapi_instance_id`, `zapi_call_id`),
    INDEX `thinkzap_calls_app_id_idx`(`app_id`),
    INDEX `thinkzap_calls_finished_at_created_at_idx`(`finished_at`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `thinkzap_calls` ADD CONSTRAINT `thinkzap_calls_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `core_apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
