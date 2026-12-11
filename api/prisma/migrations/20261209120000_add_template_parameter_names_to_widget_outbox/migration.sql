-- Nome de cada variavel do corpo do template (template com variaveis nomeadas).
--
-- Fica ao lado de `template_parameters` porque o reprocessamento da fila tem de
-- reenviar os valores com os mesmos nomes: a Meta recusa template nomeado sem
-- `parameter_name` ("Parameter name is missing or empty", codigo 100).
--
-- Coluna nullable e aditiva: row existente fica NULL e e enviada so com os valores,
-- como antes. Pode subir antes do deploy da aplicacao.
ALTER TABLE `core_thinkerszap_widget_outbox`
    ADD COLUMN `template_parameter_names` JSON NULL;
