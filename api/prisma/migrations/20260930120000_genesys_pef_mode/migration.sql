-- AlterTable
ALTER TABLE `core_genesys_org_config`
    ADD COLUMN `pef_app_name` VARCHAR(191) NULL,
    MODIFY `client_id` VARCHAR(191) NULL,
    MODIFY `client_secret` TEXT NULL;
