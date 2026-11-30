# Design

## Context

- A campanha entra por `POST /api/thinkzap/webhooks/bitrix/sms-provider` (`BitrixSmsProviderWebhookHandlerController`), um POST por destinatário. O payload (`BitrixSmsProviderWebhookRequest`) traz `code` (sender: linha e, no oficial, template), `message_id`, `message_to`, `message_body`, `bindings`, `properties`, `ts` e `auth`. **Não há id nem nome de campanha.** A documentação do `messageservice` consultada não descreve o conteúdo de `bindings`.
- O handler grava a intenção no outbox (`core_thinkerszap_widget_outbox`) com `sms_sender_code` e `sms_message_id` (único); a origem é `SMS_CAMPAIGN` no texto e `WIDGET` no template, então **o que identifica campanha é `sms_message_id IS NOT NULL`**. Uma campanha é uma row por destinatário (sem partes nem `dispatch_group_id`).
- A row de campanha **não é "rastreada"**: `isTrackedSend` exclui `smsMessageId`, e por isso `recordDeliveryProgress` devolve `untracked` (Entregue/Lido não são gravados) e o expurgo de falhas de 7 dias (`deleteExpiredFailuresBatch`, filtro `NOT: TRACKED_SEND_FILTER`) apaga essas rows. A entrega já é **reportada ao Bitrix** (`reportSmsStatus` em `process-hubmessage-delivery-status`), só não é guardada.
- O que o aviso de envio faz para as rastreadas (comentário na timeline, sino) não pode ocorrer na campanha: não há registro do CRM nem operador.
- Retenção: `THINKZAP_SEND_HISTORY_DAYS` (padrão 90) já existe em `config/env.ts` e alimenta `deleteExpiredSendHistoryBatch`.
- Reaproveitável da `aba-envios-thinkzap`: `describeSendFailure`, resolução do nome da linha pelo contexto, `thinkzapAccessMiddleware` (`canManageAccess` = administrador), padrão de página, tabela, filtros em query string e painel do front.
- CLAUDE.md: o cache e os locks do Redis não têm prefixo de ambiente; staging e produção compartilham o mesmo portal Bitrix.

## Goals / Non-Goals

**Goals:**
- Dar ao administrador uma visão por campanha com andamento, motivos de falha e destinatários.
- Guardar entrega, leitura e recusa da campanha, sem efeitos no CRM e sem mudar o que já vai para o Bitrix.
- Reter o histórico de campanha pelo prazo dos envios (90 dias) sem estourar o banco nem a consulta.

**Non-Goals:**
- Criar, pausar, cancelar ou reenviar campanha; exportação.
- Nome real da campanha do Bitrix (não chega no webhook).
- Status de entrega da Z-API; campanha aparecer na aba Envios; permissão por usuário (a aba é do administrador).

## Decisions

### 1. O lote é atribuído no recebimento, por janela de inatividade

Coluna nova `campaign_batch_id` (string nula) em `core_thinkerszap_widget_outbox`. No handler, depois das validações e do teste de duplicidade e **antes** de enfileirar, o ThinkZap obtém o id do lote da chave `(domain_id, sms_sender_code)` e o repassa a `EnqueueWidgetMessageUseCase`/`EnqueueTemplateSendService`, que o gravam na row.

- **Regra:** o mesmo `domain_id` + `code` dentro da janela (`THINKZAP_CAMPAIGN_BATCH_WINDOW_MINUTES`, padrão 30) reutiliza o lote; depois da janela, abre outro. A janela é de **inatividade** (cada disparo renova o prazo), porque o Bitrix dispara em rajada e a duração da campanha varia.
- **Como:** chave Redis `thinkzap:campaign-batch:{domainId}:{code}` com `SET NX EX` do id novo; se já existe, devolve o valor e renova o `EX`. O `NX` resolve a corrida de webhooks simultâneos (sem ele, uma rajada abriria vários lotes). Como o cache não tem prefixo, o id do domínio entra na chave e o Redis de cada ambiente usa **índice de banco distinto** (já é regra do projeto).
- **Se o Redis falhar:** cai para o banco, lendo a row de campanha mais recente do mesmo `domain_id` e `sms_sender_code`; se tem lote e `created_at` dentro da janela, reutiliza; senão abre um lote novo. Falha do Redis não recusa o disparo.
- **Alternativa descartada, agrupar na leitura** (`LAG()` sobre `created_at` por sender, janela deslizante): não precisa de coluna nem de Redis, mas a consulta de lista e de totais teria de recalcular as quebras em 90 dias do maior volume do outbox a cada abertura, e o lote mudaria de identidade se a janela fosse alterada.
- **Alternativa descartada, usar `bindings`/`properties`/`ts` do payload:** conteúdo desconhecido (ver Open Questions); se trouxer um id de campanha, ele substitui a janela.
- **Limites assumidos e mostrados na tela:** duas campanhas com o mesmo template e linha dentro da janela viram uma só; uma campanha com pausa maior que a janela vira duas. Rows antigas (sem `campaign_batch_id`) ficam fora da aba.

### 2. Campanha passa a gravar entrega, leitura e recusa, sem aviso

`isTrackedSend` continua igual: ele decide **o aviso** (comentário do CRM e sino), e a campanha não pode tê-lo. Cria-se `isCampaignSend(row)` (`smsMessageId !== null`) ao lado.

- `recordDeliveryProgress`: para campanha, grava `markDelivered`/`markRead` e **não** chama `publish` (que alimenta o aviso). O caso de uso devolve um resultado novo (`recorded-campaign`) para o log distinguir.
- `recordDeliveryRejection`: para campanha, grava `rejected_at`, `failure_code`, `failure_reason` e **não** dispara `notify-operator-delivery-failed` nem o aviso. Se a gravação for feita em outro ponto (a verificar na tarefa 4.2), a regra é a mesma.
- O reporte ao Bitrix (`reportSmsStatus`) **não muda**; a gravação é adicional e a falha dela não pode impedir o reporte (ordem: reportar, depois gravar, ou gravar sem derrubar o fluxo).
- Z-API: sem evento por mensagem, fica "Enviado". A tela avisa.

### 3. Retenção de 90 dias para campanha

- `deleteExpiredFailuresBatch` passa a **poupar** campanha com lote (`campaign_batch_id IS NOT NULL`), como já poupa as rastreadas, para a falha não sumir em 7 dias.
- `deleteExpiredSendHistoryBatch` passa a incluir campanha (`SENT`, `FAILED`, `UNKNOWN`, `createdAt` e `updatedAt` antes do corte), mesmo prazo `THINKZAP_SEND_HISTORY_DAYS`. Pendente e em envio nunca saem.
- Campanha sem lote (anterior à mudança) segue no expurgo de 7 dias como hoje.
- **Volume:** a campanha é o maior volume do outbox. O expurgo já apaga em lote com `limit`; o risco é a tabela e os índices crescerem. Mitigação: conferir o crescimento em staging e deixar o prazo configurável (o mesmo env), sem criar um prazo separado agora.

### 4. Agregação por lote no banco

Lista: `$queryRaw` parametrizado agrupando por `campaign_batch_id` com `domain_id`, `app_code` e `created_at >= max(from, agora - retenção)` fixos, devolvendo por lote: `MIN(created_at)`, `MAX(created_at)`, `sms_sender_code`, `subscription_item_id`, total e contagens condicionais. O estado de cada row (uma por destinatário) é:

| Condição | Estado |
| --- | --- |
| `read_at` preenchido | `READ` |
| `delivered_at` preenchido | `DELIVERED` |
| `rejected_at` preenchido ou fila `FAILED` | `FAILED` |
| fila `SENT` sem confirmação | `SENT` |
| fila `UNKNOWN` | `UNKNOWN` |
| fila `PENDING`/`SENDING` | `WAITING` |

(entrega prevalece sobre recusa, como em `summarizeRecipients`). Os totais da tela: **Enviados** = `SENT` + `DELIVERED` + `READ` (aceitos pelo provedor); **Entregues** = `DELIVERED` + `READ`; **Lidos** = `READ`; **Falhos** = `FAILED`; **Aguardando** = `WAITING`; `UNKNOWN` aparece à parte no detalhe. A tabela e a regra de `summarizeRecipients` ficam referenciadas em comentário nos dois lugares, e um teste de tabela cobre as combinações. O índice novo `(domain_id, campaign_batch_id)` serve ao detalhe; `(domain_id, created_at)` já existe na `aba-envios-thinkzap` e serve à lista, e só entra aqui se aquela change não tiver ido para a `develop` antes.

Detalhe: totais do lote; ranking `GROUP BY failure_code` ordenado por contagem, com o texto traduzido por `describeSendFailure`; destinatários paginados por `created_at`, filtráveis por estado e por trecho de telefone (comparado com a coluna normalizada, como na aba Envios).

### 5. Rotas, permissão e contratos (somente leitura)

Depois do `thinkzapAccessMiddleware`, com exigência de administrador (`req.thinkzapAccess.canManageAccess`); não administrador recebe recusa (`403`), sem efeito colateral. `domain_id` e `app_code` saem sempre do token.

- `GET /api/thinkzap/campaigns` — `from`, `to`, `line`, `page`, `limit` (Zod, com teto). Devolve `{ items, total, page, limit, retentionDays, batchWindowMinutes, lines }`. Item: `id` (lote), `startedAt`, `lastAt`, `line { id, name, provider }`, `template { name, language } | null` (derivado do `code` com `parseSmsSenderCode`), contagens (`total`, `waiting`, `sent`, `delivered`, `read`, `failed`, `unknown`).
- `GET /api/thinkzap/campaigns/:id` — o item mais `failureReasons[] { code, reason, count }`.
- `GET /api/thinkzap/campaigns/:id/recipients` — `status`, `destination`, `page`, `limit`. Item: `id`, `createdAt`, `destination`, `status`, `failureReason`, `timestamps { deliveredAt, readAt, rejectedAt }`. Lote de outra instalação ou inexistente: `404`.
- Estados vão como código; o front traduz. O motivo da falha vai traduzido pelo servidor.

### 6. Front

- Página `app/(thinkzap)/thinkzap/campanhas/page.tsx` (lista) e `app/(thinkzap)/thinkzap/campanhas/[id]/page.tsx` (detalhe), no padrão das irmãs (client component, filtros e página na query string com `Suspense`). Item `campanhas` em `thinkzap-aside-config.ts`, filtrado para administrador em `app/(thinkzap)/layout.tsx` como já se faz com os itens restritos.
- Lista: tabela com início, linha, template, total e uma barra de andamento (enviados, entregues, lidos, falhos) com os números ao lado; avisos fixos: o agrupamento é feito pelo ThinkZap (campanhas do mesmo template dentro de N minutos viram uma), linha Z-API informa só "Enviado", e o histórico vale N dias.
- Detalhe: cartões de totais, ranking dos motivos de falha, tabela de destinatários paginada com filtro de status e de telefone. Cliente HTTP em `_lib/`, traduções em `messages/{pt,en,es}/thinkzap/campanhas.json` e rótulo em `aside.json`.

## Risks / Trade-offs

- **Agrupamento inferido:** pode juntar duas campanhas ou partir uma. É o limite do que o Bitrix informa; fica visível na tela e documentado na spec. Se `bindings`/`properties` trouxer um id real, troca-se a regra.
- **Corrida na rajada:** vários webhooks simultâneos podem abrir lotes duplicados. Mitigado com `SET NX`; o fallback pelo banco pode, sob falha do Redis, fragmentar o lote, o que é aceitável e registrado em log (contagem, sem dado pessoal).
- **Crescimento do outbox:** campanha com 90 dias de retenção. Conferir em staging e, se pesar, reduzir o prazo da campanha por env próprio numa change seguinte.
- **Consulta agregada:** `GROUP BY` sobre o maior volume da tabela; os índices limitam o custo e o período máximo é a retenção, mas o desempenho real precisa ser medido em staging com uma campanha grande.
- **Divergência entre o `CASE` do SQL e `summarizeRecipients`:** mitigada por tabela de casos em teste e conferência em staging, como na aba Envios.
- **Gravar entrega da campanha:** hoje a campanha só reporta ao Bitrix. A gravação nova não pode atrasar nem derrubar esse reporte, nem criar aviso no CRM (testado explicitamente).
- **Privacidade:** telefone e texto de muitos contatos numa tela: só administrador, e nada em log.
- **Homologação e produção compartilham o portal Bitrix:** a campanha de teste em staging usa o provedor da linha de staging; nada nesta change dispara envio, só leitura e gravação de status.

## Migration Plan

1. Migration aditiva (coluna nula e índice), aplicada pelo `prisma migrate deploy` do CI; sem backfill. Campanhas em andamento no deploy ficam sem lote e fora da aba, o que é esperado.
2. Variáveis novas (`THINKZAP_CAMPAIGN_BATCH_WINDOW_MINUTES`) em `api/.env.example` e `config/env.ts`, com padrão que dispensa configuração.
3. Rollback: a coluna é nula e ignorada pelo código antigo; reverter o deploy basta. O expurgo antigo volta a apagar a campanha em 7 dias.

## Open Questions

- **O payload real traz algo de `bindings`, `properties` ou `ts` que identifique a campanha?** **Resolvida em 2026-11-30: não.** Captura em staging (1 destinatário de uma campanha de teste): `bindings` ausente; `properties` só com `phone_number` e `message_text` (string); `ts`, `module_id` e `type` (string). Nenhum campo de campanha, então a decisão 1 segue a janela de inatividade. Limite da evidência: uma única amostra, e o conteúdo dos valores de `ts` e `module_id` não foi inspecionado (só o tipo); se a primeira campanha real mostrar outro formato, reabrir.
- **Janela padrão de 30 minutos:** premissa, ajustável por env; vale revisar com uma campanha real.
- **Administrador apenas:** premissa por a campanha não ter remetente; abrir para outros perfis é uma change futura.
