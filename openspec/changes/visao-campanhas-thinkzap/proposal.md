# Proposal

## Why

A campanha de marketing do Bitrix dispara pelo ThinkZap (provedor de SMS do `messageservice`, um POST por destinatário) e o volume é o maior do produto, mas dentro do app não há onde ver o que aconteceu: a única visão é a tela de campanha do próprio Bitrix, que só mostra "na fila" ou "falhou". Quem pergunta "a campanha de ontem chegou?" ou "por que a Meta recusou tantos?" não tem resposta. A aba **Envios** (change `aba-envios-thinkzap`) deixou a campanha de fora de propósito, porque ela não tem operador nem registro do CRM e porque a unidade natural de consulta é a campanha, não o destinatário.

## What Changes

- Nova aba **Campanhas** no ThinkZap (`/thinkzap/campanhas`): lista as campanhas com total de destinatários, enviados, entregues, lidos e falhos, mais a linha e o template usados e o início e o fim do disparo.
- Detalhe da campanha em painel lateral ou página: totais, ranking dos motivos de falha (traduzidos, com o código da Meta) e a lista paginada de destinatários com status, filtrável por status.
- **A campanha passa a ser agrupada pelo ThinkZap em lotes.** O Bitrix não manda identificador nem nome de campanha no webhook (só `code`, `message_id`, `message_to`, `message_body`, `bindings`, `properties`, `ts`). Um lote é o conjunto de destinatários do mesmo sender (`code`, ou seja, a mesma linha e o mesmo template) que chegam sem intervalo maior que a janela de agrupamento. O lote recebe um id gravado no outbox no momento do disparo.
- As rows de campanha passam a ser **acompanhadas**: o ThinkZap grava Entregue, Lido e a recusa posterior ao aceite (hoje ignora, porque `isTrackedSend` exclui `smsMessageId`), sem mudar o status que já é reportado ao Bitrix.
- Retenção própria do histórico de campanha (mesmo prazo configurável de 90 dias dos envios rastreados), em vez de cair no expurgo de 7 dias das falhas.
- **Visibilidade:** só o administrador do ThinkZap vê a aba e a API; campanha não tem remetente.
- API nova, somente leitura, atrás do `thinkzapAccessMiddleware` com exigência de administrador. Textos em pt, en e es.
- Migration aditiva: coluna do id do lote no outbox e índices para a consulta.

Fora do escopo: criar, pausar, cancelar ou reenviar campanha, exportação, nome real da campanha do Bitrix (não chega no webhook), campanha por SMS comum, status de entrega da Z-API (linha Z-API segue em "Enviado"), e a campanha aparecer na aba Envios.

## Capabilities

### New Capabilities

- `thinkzap/visao-campanhas`: agrupamento em lotes dos disparos da campanha de marketing, acompanhamento de entrega e leitura, retenção do histórico e consulta (lista, detalhe, motivos de falha) restrita ao administrador.

### Modified Capabilities

Nenhuma. A spec de `thinkzap/aba-envios` (ainda como delta na change `aba-envios-thinkzap`) já diz que campanha não aparece na lista de Envios, e isso continua valendo. O status da campanha reportado ao Bitrix (`reportSmsMessageStatus`) não muda.

## Impact

- **Banco:** migration aditiva em `core_thinkerszap_widget_outbox`: coluna `campaign_batch_id` (nula) e índices por instalação, lote e data. Sem alterar migration existente.
- **API (`modules/thinkzap`):** handler do webhook `bitrix-sms-provider` atribui o lote; `isTrackedSend`, `record-delivery-progress` e `process-hubmessage-delivery-status` passam a gravar entrega, leitura e recusa também para campanha; expurgo (`deleteExpiredFailuresBatch`, `deleteExpiredSendHistoryBatch`) trata campanha como histórico de 90 dias; repositório de consulta, casos de uso, controllers e rotas novos.
- **Redis:** chave curta por instalação e sender para reutilizar o id do lote durante a rajada (cache sem prefixo: usar índice de Redis distinto por ambiente).
- **Front:** página `app/(thinkzap)/thinkzap/campanhas`, item em `thinkzap-aside-config.ts` visível só a administrador, cliente HTTP em `_lib`, traduções em `messages/{pt,en,es}/thinkzap`.
- **Volume:** a campanha é o maior volume do outbox; reter 90 dias aumenta a tabela e a consulta agrega por lote, então o desempenho precisa ser conferido em staging.
- **Privacidade:** a lista de destinatários expõe telefone e o texto renderizado; só administrador, nada disso em log.
- **Dependência:** reaproveita a leitura de status da `aba-envios-thinkzap` (`describeSendFailure`, nomes de linha) e os eventos de status da `status-entrega-envios-thinkzap`.
