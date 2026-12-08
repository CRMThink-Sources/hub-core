# Design

## Context

Ver `proposal.md` (Why) e a spec `thinkzap/reacao-mensagem-whatsapp` para o comportamento.

Estado atual, lido no código:

- A Z-API entrega a reação como `ReceivedCallback` com o objeto `reaction` (`value`, `reactionBy`, `referencedMessage.messageId`). O tipo está em `z-api.d.ts:98-108`, hoje **não opcional** — mas só existe em evento de reação.
- `ReceivedMessageHandler.handle` não olha `reaction`: um evento com `fromMe: false` vai para a fila como `received-message` e entra no `ProcessZApiInboundMessageUseCase`, o mesmo das mensagens; com `fromMe: true` vai como `sent-by-me` para o espelhamento. O comportamento exato de uma reação nesses dois fluxos não foi confirmado, e os dois são errados para ela (é conteúdo sem texto nem arquivo). Isso é o primeiro risco a fechar na implementação.
- O vínculo está em `ThinkzapMessage` (`core_thinkerszap_messages`): `providerMessageId` ↔ `bitrixMessageId`, ambos com unique composto com `instanceId` (`uq_msg_instance_provider`, `uq_msg_instance_bitrix`). `findByProviderMessageId` já existe.
- `bitrixMessageId` só é preciso quando vem do evento do Bitrix (resposta do operador) ou do retorno de `im.message.add` (espelhamento). Na mensagem recebida do contato vem da heurística `im.dialog.get → last_message_id`, que pode ser `null` ou trocada. Widget e robôs não gravam `bitrixMessageId`.
- O app já registra e usa o bot v2 (`ensureBitrixBotId`, `imbot.v2.Bot.register/list`), com o `botId` resolvido e cacheado.
- Medido em portal real: `imbot.v2.Chat.Message.Reaction.add` funciona em canal aberto sem o bot ser participante do chat, e aceita o conjunto de códigos listado na doc do Bitrix.
- Chamadas ao Bitrix passam por `shared/infra/bitrix-limits` (via `BitrixClient`); o Bitrix recusa muitas chamadas com **HTTP 200 + `error`** no corpo, e `callMethod` só lança em falha de transporte.

## Goals / Non-Goals

**Goals:**
- Reação do contato (1:1, Z-API) aparece na mensagem certa do Bitrix, troca e remoção incluídas.
- Nunca reagir na mensagem errada: na dúvida, não replicar e dizer por quê no log do job.
- Nenhuma reação vira mensagem no canal aberto.

**Non-Goals:**
- Linha oficial (HubMessage): o payload de reação do wamid não foi mapeado; fica para uma change própria.
- Reação em grupo: o bot é um único autor no Bitrix, então reações de vários participantes na mesma mensagem se sobrescreveriam.
- Reação do operador no Bitrix indo para o WhatsApp (sentido contrário).
- Corrigir a heurística do `bitrixMessageId` do inbound ou gravá-lo em widget/robôs.

## Decisions

### 1. Roteamento antes da fila, por um tipo de job próprio
`ReceivedMessageHandler.handle` testa `event.reaction` **antes** do ramo `fromMe`. Reação com `fromMe: true` é descartada ali, sem I/O (como o `fromApi` já é). As demais vão para `enqueueThinkzapInboundJob` com `type: 'reaction'`, e o `thinkzap-inbound.worker` despacha esse tipo para um caso de uso novo, sem passar por `ProcessZApiInboundMessageUseCase`.

`jobId` determinístico `zapi-reaction-{messageId}-{time}-{value}` (`value` vazio vira `removed`): a Z-API pode reusar o `messageId` quando o mesmo contato troca a reação na mesma mensagem, e o BullMQ guarda o `jobId` por 24h (`THINKZAP_INBOUND_JOB_OPTIONS`). Só com o `messageId`, "👍 → ❤️ → 👍" perderia o terceiro evento como se fosse reentrega; com horário e valor, só a reentrega **idêntica** colapsa. (Sem `:` na chave — o BullMQ rejeita.)

*Alternativa descartada:* tratar dentro de `ProcessZApiInboundMessageUseCase`. Ele resolve linha, credencial e contato para entregar **mensagem**, e o objetivo aqui é o contrário: reação não pode abrir chat nem criar linha. Misturar obriga guardas espalhadas pelo fluxo.

`reaction` passa a `reaction?:` em `z-api.d.ts`, para o compilador forçar o teste de presença.

### 2. Caso de uso `ReplicateZApiReactionToBitrix`
Recebe dependências por parâmetro (ports/repositórios, sem importar infra), no padrão dos outros casos de uso. Passos, cada desfecho de "não replica" termina **sem falha** com `appendJobLog` e sai:

1. Grupo (`event.isGroup`) → ignora.
2. Resolve instância, linha ativa e credencial do Bitrix com os mesmos helpers que o inbound usa (`loadZApiInstance`, `resolveActiveZApiLine`, `resolveZApiBitrixAccess`), para não duplicar a regra de "linha existe e está ativa". Linha ausente ou inativa → descarta com log.
3. `messageRepo.findByProviderMessageId(instanceDbId, referencedMessage.messageId)`. Não achou → log "mensagem não encontrada".
4. `bitrixMessageId` nulo → log "mensagem sem id no Bitrix".
5. Reação nova (valor não vazio): mapeia o emoji (decisão 3). Sem equivalente → log com o emoji e sai. Com equivalente → se já há código aplicado e é diferente, `Reaction.delete` do antigo; depois `Reaction.add` do novo; só então grava o código na linha.
6. Reação vazia: se há código aplicado, `Reaction.delete` e limpa o código; se não há, sai sem chamar o Bitrix.

O `instanceId` usado na busca é o do banco (o mesmo que `persistInboundSnapshot` grava), não o id textual da Z-API; confirmar ao implementar, pois há um backfill (`backfill-message-provider-instance-id`) que indica que essa coluna já teve outra forma.

*Ordem delete → add:* se o `add` falhar depois do `delete`, a mensagem fica sem reação em vez de com a velha — aceitável, e o código gravado reflete isso (decisão 4).

### 3. Mapa emoji → código do Bitrix, função pura
Um módulo `map-whatsapp-reaction-to-bitrix` com tabela `emoji → código`, sem I/O e com teste de tabela. Antes de comparar, normaliza: remove o seletor de apresentação (U+FE0F) e os modificadores de tom de pele (U+1F3FB–U+1F3FF), para `👍🏽` e `❤️` caírem em `👍` e `❤`.

Entram só os códigos cuja descrição na doc do Bitrix é inequívoca (nome do código = nome do emoji), por exemplo: 👍 `like`, 👎 `dislike`, 😂 `faceWithTearsOfJoy`, ❤ `redHeart`, 😐 `neutralFace`, 🔥 `fire`, 🙂 `slightlySmilingFace`, 😉 `winkingFace`, 🙁 `slightlyFrowningFace`, 😭 `loudlyCryingFace`, 😛 `faceWithStuckOutTongue`, 😜 `faceWithStuckOutTongueAndWinkingEye`, 😎 `smilingFaceWithSunglasses`, 😕 `confusedFace`, 😳 `flushedFace`, 🤔 `thinkingFace`, 😈 `smilingFaceWithHorns`, 🤒 `faceWithThermometer`, 💩 `poo`, 💪 `flexedBiceps`, 👏 `clappingHands`, ✋ `raisedHand`, 😍 `smilingFaceWithHeartEyes`, 🥰 `smilingFaceWithHearts`, 🥺 `pleadingFace`, 😌 `relievedFace`, 🙏 `foldedHands`, 👌 `okHand`, 🤘 `signHorns`, 🤟 `loveYouGesture`, 🤡 `clownFace`, 🥳 `partyingFace`, ❓ `questionMark`, ❗ `exclamationMark`, 💡 `lightBulb`, 💣 `bomb`, 💤 `sleepingSymbol`, ❌ `crossMark`, ✅ `whiteHeavyCheckMark`, 👀 `eyes`, 🤝 `handshake`, 💯 `hundredPoints`.

Os códigos cuja descrição não diz o emoji (`cry` "Sad", `laugh` "Laughing", `kiss` "Admiring", `wonder` "Shocked", `angry` "Angry", `facepalm`) ficam **fora da primeira versão**, até conferir na tela do Bitrix qual ícone cada um mostra. Errar o ícone troca o significado da reação, o que é pior que não replicar. Emoji fora da tabela → ignorado com log (spec).

*Alternativa descartada:* mapear tudo por semelhança. Descartada pelo motivo acima.

### 4. Guardar o último código aplicado na linha da mensagem
Coluna nova nullable em `ThinkzapMessage` (nome a fixar na migration, p.ex. `bitrixReaction VARCHAR(64)`), gravada só depois que o Bitrix aceitou. Motivo: `Reaction.delete` exige o código que está aplicado, e o evento da Z-API traz só o valor **atual**, não o anterior; sem guardar, trocar e remover não são possíveis.

Em conversa 1:1 há um contato por mensagem, então uma coluna basta (por isso grupo está fora de escopo: precisaria de uma linha por participante).

*Alternativas descartadas:* (a) Redis com TTL — perde o estado e a remoção passa a depender de expiração; (b) tabela própria de reações — peso de migration e repositório sem ganho para 1:1; (c) tentar `delete` com todos os códigos — dezenas de chamadas ao Bitrix por troca.

Migration nova (nunca editar as existentes), `ADD COLUMN` nulo, sem backfill. Passar por `guardiao-migrations` antes do merge.

### 5. Chamada ao Bitrix
`bitrixClient.callMethod('imbot.v2.Chat.Message.Reaction.add' | '.delete', { botId, messageId, reaction })` com o `botId` de `ensureBitrixBotId` (mesmo cache dos avisos). A resposta é lida pelo corpo: sucesso é `result === true`; `error`/`error_description` no corpo contam como recusa mesmo com HTTP 200, e `false` também. Recusa → log com a resposta crua do Bitrix e **não** grava o código; o job termina sem lançar (sem retentativa: repetir não muda uma recusa do Bitrix, e a reentrega duplicaria reação).

Uma falha de **transporte** (rede, 5xx) pode lançar e usar a retentativa normal da fila; a chamada é idempotente (adicionar a mesma reação duas vezes termina no mesmo estado).

## Risks / Trade-offs

- **Reação na mensagem errada, por `bitrixMessageId` impreciso no inbound** (heurística `last_message_id`, corrida entre mensagens simultâneas) → não há como detectar aqui; limitação declarada no proposal. Mitigação: só replicar quando o id existe, nunca "adivinhar" outra mensagem. Reação a mensagem do operador é precisa.
- **Reação a mensagem de widget/robô não aparece** → `bitrixMessageId` nulo; log diz o motivo. Corrigir exige gravar o id nesses caminhos, fora desta change.
- **Evento de reação hoje cai no fluxo de mensagem** *(achado por leitura de código; falta conferir nos logs reais, tarefa 1.1)*: com `fromMe: false` o evento vai como `received-message` e `extractQuoteInput`/`resolveInboundText` o leem como `TEXT` com texto vazio (não olham `reaction`). O fluxo então posta no canal aberto uma mensagem vazia (ou o Bitrix recusa) e `persistInboundSnapshot` grava uma linha em `ThinkzapMessage` com `providerMessageId` = id do **evento de reação** e texto vazio. O roteamento da decisão 1 elimina os dois efeitos; linhas antigas assim já gravadas ficam como estão.
- **`delete` aceito e `add` recusado** deixa a mensagem sem reação → aceitável e consistente com o código gravado (limpo).
- **Bot como único autor** → no Bitrix a reação aparece "do bot", não do contato. Em 1:1 o contexto basta; é a razão de grupo estar fora.
- **Janela de deploy** *(lido em `thinkzap-inbound.worker.ts`)*: `processJob` escolhe o ramo por `source`; um job `source: 'z-api'` com `type: 'reaction'` cai hoje no ramo genérico `z-api` e é processado como mensagem. Logo, (a) o ramo `reaction` tem de vir **antes** do genérico `z-api`, como o `sent-by-me` já faz; (b) worker antigo recebendo o job novo se comporta como hoje (mensagem vazia), não pior; subir API e worker juntos evita isso.
- **`instanceId` da busca** *(lido em `process-z-api-inbound-message.use-case.ts`)*: o snapshot grava `instance.id` (id do banco), e é esse mesmo valor que `findByProviderMessageId` recebe. A reação usa `instance.id` de `getInstanceByInstanceId(event.instanceId)`.
- **`loadZApiInstance` lança** quando a instância não existe, o que contradiz a spec (linha ausente → sem falha). O caso de uso da reação resolve a instância por conta própria e, se ausente, registra e encerra sem lançar; `resolveActiveZApiLine` e `resolveZApiBitrixAccess` são reaproveitados.

## Migration Plan

1. Migration `ADD COLUMN` nulo na tabela de mensagens (`prisma migrate deploy` no CI).
2. Deploy da API e do worker de entrada juntos (ver risco de janela).
3. Validar em staging com número de teste: reagir a mensagem do operador, reagir a mensagem recebida, trocar, remover, emoji sem mapa, grupo. Lembrar que homologação e produção dividem o portal Bitrix: usar chat de teste combinado.
4. Rollback: reverter o deploy; a coluna nula fica inerte e pode ficar.

## Open Questions

- Qual ícone cada código ambíguo (`cry`, `laugh`, `kiss`, `wonder`, `angry`, `facepalm`) mostra na tela do Bitrix, para decidir se entram numa segunda versão do mapa.
- Se `Reaction.add` com um código diferente **substitui** a reação do bot ou acumula (a decisão 2 faz `delete` antes por segurança, então não bloqueia).
