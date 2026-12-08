# Tasks

## 1. Confirmar o estado atual (sem alterar código)

- [ ] 1.1 (achado por leitura de código já anotado no `design.md`; falta confirmar nos logs reais) Ler na aba Logs de jobs recentes (ou no Loki) o que aconteceu com um evento de reação nos fluxos `received-message` e `sent-by-me`, e anotar o achado no `design.md` (Risks). Verificação: a nota diz se a reação hoje some, vira mensagem vazia ou falha.
- [x] 1.2 Conferir como `thinkzap-inbound.worker.ts` trata um `type` de job desconhecido. Verificação: nota no `design.md` dizendo se descarta sem falhar ou se API e worker precisam subir juntos.
- [x] 1.3 Confirmar qual `instanceId` (do banco ou da Z-API) `ThinkzapMessage` guarda e qual `findByProviderMessageId` espera, lendo `persistInboundSnapshot` e o repositório. Verificação: nota no `design.md`.

## 2. Coluna do código da reação

- [x] 2.1 Adicionar a coluna nullable do código de reação a `ThinkzapMessage` em `api/prisma/schema.prisma` e criar a migration nova (escrita à mão no padrão das existentes, porque `migrate dev` rodaria contra o banco do `api/.env`, que não se sabe qual é; `20261208120000_add_bitrix_reaction_to_thinkzap_messages`) (sem editar migration existente). Verificação: o SQL gerado é só `ADD COLUMN` nulo, e `yarn prisma:generate` roda sem erro.
- [x] 2.2 Estender `ThinkzapMessageRecord`, `mapRow` e o repositório com leitura e gravação do código (método tipado, p.ex. `updateBitrixReaction`). Verificação: teste do repositório (ou do mapper) cobrindo gravar, ler e limpar; `yarn test` do arquivo passa.
- [x] 2.3 Rodar o agente `guardiao-migrations` sobre a migration. Verificação: sem apontamento de risco para `prisma migrate deploy` em banco com dados.

## 3. Mapa de emoji

- [x] 3.1 Criar a função pura de mapeamento emoji → código do Bitrix com a tabela do design (só os códigos inequívocos), normalizando U+FE0F e tom de pele. Verificação: teste de tabela cobrindo cada entrada, `👍🏽` → `like`, `❤️` → `redHeart`, emoji desconhecido → `null` e string vazia → `null`.

## 4. Chamada ao Bitrix

- [x] 4.1 Criar a porta e o adapter de reação (`add`/`delete`) sobre `BitrixClient.callMethod`, com o `botId` de `ensureBitrixBotId`, lendo o corpo da resposta: `result === true` é sucesso, e `error`/`error_description` ou `false` com HTTP 200 contam como recusa. Verificação: teste com `vi.fn<Contrato['método']>` cobrindo sucesso, recusa no corpo e falha de transporte.

## 5. Caso de uso

- [x] 5.1 Implementar `ReplicateZApiReactionToBitrix` com os passos da decisão 2 do design (grupo, linha ativa, mensagem não encontrada, sem `bitrixMessageId`, emoji sem mapa, troca, remoção, remoção sem código aplicado), cada desfecho de não replicar terminando sem falha e com `appendJobLog`. Verificação: testes por cenário da spec (um `it` por scenario) e `yarn test` do arquivo passa.
- [x] 5.2 Garantir que o código só é gravado depois de o Bitrix aceitar, e que `delete` aceito seguido de `add` recusado deixa o código limpo. Verificação: teste dedicado a essa ordem.

## 6. Webhook e worker

- [x] 6.1 Tornar `reaction` opcional em `z-api.d.ts` e fazer `ReceivedMessageHandler` testar a reação antes do ramo `fromMe`: reação `fromMe` é descartada sem I/O, as demais entram na fila como `type: 'reaction'` com `jobId` `zapi-reaction-{messageId}-{time}-{value}` (sem `:`). Verificação: teste do handler cobrindo reação 1:1, reação `fromMe`, mensagem comum (continua `received-message`) e `jobId` sem `:`.
- [x] 6.2 Despachar `type: 'reaction'` no `thinkzap-inbound.worker.ts` para o caso de uso novo, e montar a dependência em `composition-root`/`main`. Verificação: teste do despacho; `yarn check-types` limpo.
- [x] 6.3 Confirmar que o evento de reação não chega mais a `ProcessZApiInboundMessageUseCase` nem ao espelhamento. Verificação: teste do worker mostrando que `received-message` e `sent-by-me` não são chamados para uma reação.

## 7. Verificação do pacote e validação

- [x] 7.1 Rodar na `api/`: `yarn check-types`, `yarn lint` (zero warnings) e `yarn test`. Verificação: os três passam; falha preexistente em teste que a change não toca vai dita no commit e no PR.
- [x] 7.2 Rodar `openspec validate reacao-whatsapp-bitrix --strict`. Verificação: sem erro.
- [ ] 7.3 Validar em staging, com número de teste e chat combinado (homologação e produção dividem o portal Bitrix): reagir a mensagem do operador, reagir a mensagem recebida, trocar a reação, remover, emoji sem mapa e grupo. Verificação: cada caso se comporta como a spec; registrar o resultado aqui. **Pendente até o deploy em staging — não marcar antes.**
- [ ] 7.4 Conferir na tela do Bitrix o ícone de `cry`, `laugh`, `kiss`, `wonder`, `angry` e `facepalm` e decidir se entram no mapa. Verificação: decisão anotada no `design.md`; se entrarem, estender a tabela da tarefa 3.1 com teste.
- [ ] 7.5 Depois do deploy e da validação, arquivar a change com `/opsx:archive`.
