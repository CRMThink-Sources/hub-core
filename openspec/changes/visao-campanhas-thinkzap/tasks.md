# Tasks

## 1. Verificação do payload da campanha (portão da decisão 1)

- [x] 1.1 No handler `bitrix-sms-provider`, registrar em log de nível `info`, **só as chaves e os tipos** de `bindings`, `properties` e `ts` (nunca valores, telefone ou texto), atrás de uma flag de env desligada por padrão (`THINKZAP_SMS_PAYLOAD_SHAPE_LOG`, documentada em `api/.env.example` e lida em `config/env.ts`). Verificar: teste do handler confirma que, com a flag ligada, o log só contém nomes e tipos de chave e, desligada, não loga nada novo. Depois do deploy em staging, disparar uma campanha de teste e anotar no `design.md` (Open Questions) se existe um id estável de campanha; se existir, **parar e revisar a decisão 1 com o usuário** antes de seguir para o grupo 3.

## 2. Banco

- [x] 2.1 Em `api/prisma/schema.prisma`, adicionar em `ThinkzapWidgetOutbox` a coluna `campaignBatchId String? @map("campaign_batch_id")` e `@@index([domainId, campaignBatchId])`, com comentário do porquê (lote inferido pelo ThinkZap, ver design). Criar a migration SQL aditiva à mão (`ALTER TABLE ... ADD COLUMN` e `CREATE INDEX`), sem rodar `migrate dev/deploy` contra banco, e rodar `yarn prisma:generate`. Se a change `aba-envios-thinkzap` ainda não estiver na `develop`, incluir também o índice `(domain_id, created_at)` de que a lista depende, sem duplicá-lo. Verificar: `git diff --stat api/prisma/migrations` mostra só a pasta nova, nome dos índices com até 64 caracteres, e o `guardiao-migrations` aprova.

## 3. Lote no recebimento do disparo

- [x] 3.1 Em `config/env.ts`, ler `THINKZAP_CAMPAIGN_BATCH_WINDOW_MINUTES` (inteiro ≥ 1, padrão 30, mesma validação de `parseSendHistoryDays`) e documentar em `api/.env.example`. Verificar: teste de tabela do parser (vazio, válido, zero, texto, decimal).
- [x] 3.2 Criar `ResolveCampaignBatch` em `modules/thinkzap/application/` (porta de Redis e de repositório por parâmetro): chave `thinkzap:campaign-batch:{domainId}:{code}`, `SET NX EX` do id novo, renovação do `EX` quando já existe, e fallback pelo banco (row de campanha mais recente do mesmo domínio e `sms_sender_code` dentro da janela) quando o Redis falha, sem nunca lançar erro para o handler. Verificar: testes cobrem primeiro disparo abre lote, disparos dentro da janela reutilizam, disparo depois da janela abre outro, `code` ou domínio diferentes não misturam, duas chamadas concorrentes devolvem o mesmo id (`SET NX`), Redis fora cai para o banco e Redis e banco fora ainda devolve um id novo com log de contagem.
- [x] 3.3 Fazer `EnqueueWidgetMessageUseCase` e `EnqueueTemplateSendService` aceitarem `campaignBatchId` e gravá-lo na row (campo opcional, só campanha), e o handler chamar `ResolveCampaignBatch` depois do teste de duplicidade e antes de enfileirar, nos dois ramos (`dispatchText` e `dispatchTemplate`). Verificar: testes do handler confirmam o id gravado nos dois ramos, que o reenvio com o mesmo `message_id` não resolve nem grava lote de novo, e que as recusas (`refuse`) continuam como antes; `yarn test` nos arquivos afetados.

## 4. Entrega, leitura e recusa da campanha

- [x] 4.1 Criar `isCampaignSend(row)` em `domain/send-notice.ts` e fazer `recordDeliveryProgress` gravar `markDelivered`/`markRead` para campanha **sem** chamar `publish`, devolvendo um resultado próprio para o log. Verificar: testes em `record-delivery-progress.test.ts` cobrem campanha entregue e lida gravada, nenhum `publish` chamado, evento repetido contado como duplicado e envio rastreado normal inalterado.
- [x] 4.2 Localizar onde a recusa posterior ao aceite é gravada (`record-delivery-rejection.ts` e a chamada em `process-hubmessage-delivery-status`) e fazer a campanha gravar `rejected_at`, `failure_code` e `failure_reason` sem disparar aviso no CRM nem `notifyOperatorDeliveryFailed`, preservando o reporte `undelivered` ao Bitrix. Verificar: testes cobrem campanha recusada gravada, nenhum aviso criado, `reportSmsStatus` ainda chamado com `undelivered`, e uma falha na gravação não impede o reporte ao Bitrix.

## 5. Retenção

- [x] 5.1 Em `PrismaWidgetOutboxRepository`, fazer `deleteExpiredFailuresBatch` poupar rows de campanha com lote e `deleteExpiredSendHistoryBatch` incluí-las (`SENT`, `FAILED`, `UNKNOWN`, `createdAt` e `updatedAt` antes do corte; pendente e em envio nunca), atualizando os comentários e `TRACKED_SEND_FILTER`/filtros sem alterar o que vale para as rastreadas. Verificar: testes do repositório confirmam que campanha com lote e 30 dias não é apagada pelo expurgo de falhas, é apagada pelo de histórico após 90 dias, campanha na fila nunca sai e campanha sem lote segue apagada em 7 dias.

## 6. Consulta no repositório

- [x] 6.1 Criar o módulo puro de filtros em `domain/campaign-list-filters.ts` (período padrão 30 limitado à retenção, `page`/`limit` com teto, status aceitos, normalização do trecho de telefone para dígitos) com teste ao lado. Verificar: `yarn test` no arquivo cobre período acima da retenção limitado, status inválido recusado, `limit` acima do teto e telefone com máscara.
- [x] 6.2 Criar `PrismaCampaignRepository` em `infra/persistence/repositories/` com `listBatches`, `findBatch`, `listFailureReasons` e `listRecipients`: `$queryRaw` parametrizado (nunca interpolação) com `domain_id`, `app_code` e `campaign_batch_id IS NOT NULL` fixos, contagens condicionais pela tabela da decisão 4 e a regra comentada ao lado de `summarizeRecipients`. Verificar: teste do repositório confirma nenhum valor do usuário no SQL, isolamento por `domain_id`/`app_code`, detalhe de lote de outra instalação devolvendo `null` e os totais para uma massa de rows de todos os estados (entrega prevalecendo sobre recusa).

## 7. Casos de uso

- [x] 7.1 Criar `ListCampaigns` e `GetCampaign` em `application/`: nome e provedor da linha pelo contexto da instalação, template derivado do `code` com `parseSmsSenderCode`, totais (Enviados, Entregues incluindo Lidos, Lidos, Falhos, Aguardando), ranking de motivos traduzido com `describeSendFailure` no idioma da instalação (frase genérica sem motivo). Verificar: testes cobrem linha sem nome, sender de linha (sem template) e de template, ranking ordenado, motivo em pt, en e es e totais coerentes (100/90/60/30/10 do cenário da spec).
- [x] 7.2 Criar `ListCampaignRecipients`: paginação, filtro de estado e telefone, estado por row e motivo traduzido; lote de outra instalação ou inexistente vira "não encontrado". Verificar: testes cobrem filtro por Falhou, paginação, lote alheio e que o telefone completo só sai neste caso de uso (nunca em log).

## 8. API

- [x] 8.1 Criar os controllers `GET /campaigns`, `GET /campaigns/:id` e `GET /campaigns/:id/recipients` (Zod para `from`, `to`, `line`, `status`, `destination`, `page`, `limit`), as factories em `main/` e registrar as rotas em `routes.ts` **depois** de `thinkzapAccessMiddleware`, recusando quem não for administrador (`canManageAccess`). Verificar: testes de controller cobrem parâmetros inválidos (400), operador não administrador (403), lote alheio (404) e o formato do contrato; teste de rotas garante as três atrás do middleware (como `routes-insights-permission.test.ts`).
- [x] 8.2 Garantir que nenhum log novo carrega telefone ou texto de mensagem (só contagem, filtros e ids). Verificar: busca nos arquivos novos por `logger` mostra só campos sem dado pessoal, conferida em revisão, e teste do caso de uso confirma o log do detalhe sem telefone.

## 9. Front

- [x] 9.1 Adicionar o item `campanhas` em `thinkzap-aside-config.ts` e o rótulo nos três `aside.json`, visível só a administrador em `app/(thinkzap)/layout.tsx`. Verificar: teste do filtro de links mostra o item para administrador e o esconde para quem não é, e `yarn check-types` passa.
- [x] 9.2 Criar `_lib/thinkzap-campaigns-client.ts` (lista, detalhe e destinatários sobre `resolveThinkzapClient`), os tipos do contrato e os helpers puros (query string dos filtros, barra de andamento com proporções que somam 100% e rótulo e cor por estado) com `.test.ts`. Verificar: `yarn test` no front cobre ida e volta dos filtros, valor inválido caindo no padrão, campanha com total zero sem divisão por zero e todos os estados mapeados.
- [x] 9.3 Criar as páginas `campanhas/page.tsx` (lista com filtro de período e linha, paginação, avisos de agrupamento pelo ThinkZap, de Z-API e de retenção) e `campanhas/[id]/page.tsx` (cartões de totais, ranking de motivos e tabela de destinatários com filtro de status e telefone, paginada), com estados de carregando, vazio e erro. Criar `messages/{pt,en,es}/thinkzap/campanhas.json`. Verificar: `yarn check-types`, `yarn lint` e `yarn test` no front passam e as três línguas têm as mesmas chaves.

## 10. Integração

- [x] 10.1 Rodar `yarn check-types`, `yarn lint` (zero warnings) e `yarn test` na `api` e no `front`, mais o `guardiao-migrations` e o `auditor-ambientes` (env e Redis novos). Verificar: tudo verde, ou falha preexistente fora desta change dita no commit e no PR.
- [ ] 10.2 Antes do deploy, conferir que o `REDIS_URL` de staging e o de produção (`ENV_API` de cada GitHub Environment) usam índices de banco de Redis diferentes, porque a chave do lote não tem prefixo de ambiente e o portal Bitrix é o mesmo. Em staging, com uma campanha de teste pequena pela linha de staging (portal compartilhado: flags de efeito externo desligadas): conferir que os destinatários caem num único lote, que os totais por estado da lista batem com a contagem manual de uma campanha pequena (o `CASE` de `prisma-campaign.repository.ts` contra `summarizeRecipients`, inclusive entrega prevalecendo sobre recusa), que Entregue e Lido aparecem na lista, que nenhum comentário ou sino foi criado no CRM, que o status na tela de campanha do Bitrix segue igual, que o expurgo não apaga a campanha em 7 dias e medir o tempo da consulta de lista com uma campanha grande e o crescimento do outbox. Registrar o resultado neste arquivo e deixar pendente, se não feito antes do merge, a validação em staging e o arquivamento da change.
