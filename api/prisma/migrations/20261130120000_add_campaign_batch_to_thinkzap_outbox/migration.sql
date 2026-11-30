-- Aba Campanhas do ThinkZap: id do lote da campanha de marketing no outbox e o indice
-- que serve ao detalhe e a lista de destinatarios.
--
-- Aditiva: coluna nula (sem default, sem backfill) e CREATE INDEX. As rows anteriores
-- ficam com NULL e fora da aba. O codigo antigo ignora a coluna, entao o rollback do
-- deploy nao exige reverter o banco.

-- AlterTable
ALTER TABLE `core_thinkerszap_widget_outbox` ADD COLUMN `campaign_batch_id` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `core_thinkerszap_widget_outbox_domain_id_campaign_batch_id_idx` ON `core_thinkerszap_widget_outbox`(`domain_id`, `campaign_batch_id`);
