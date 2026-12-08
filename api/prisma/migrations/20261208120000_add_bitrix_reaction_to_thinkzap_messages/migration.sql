-- Ultimo codigo de reacao que o bot aplicou na mensagem do Bitrix quando o contato reagiu
-- no WhatsApp (ex.: `like`, `redHeart`). `Reaction.delete` do Bitrix exige o codigo que
-- esta aplicado, e o evento da Z-API traz so o valor atual: sem guardar, trocar e remover
-- a reacao nao sao possiveis.
--
-- Coluna nullable, sem backfill: `NULL` = nenhuma reacao aplicada pelo sistema. Pode subir
-- antes do deploy da aplicacao.
ALTER TABLE `core_thinkerszap_messages` ADD COLUMN `bitrix_reaction` VARCHAR(191) NULL;
