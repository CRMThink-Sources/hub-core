# Proposal

## Why

Quando o contato reage a uma mensagem no WhatsApp (👍, ❤️, 😂…), o operador não vê nada no Contact Center do Bitrix24: a reação é uma resposta tácita ("ok", "obrigado", "gostei") que hoje se perde. O Bitrix tem reação de mensagem no chat, e foi testado em canal aberto que `imbot.v2.Chat.Message.Reaction.add` funciona com o bot do ThinkZap **sem o bot ser participante do chat** (ao contrário de `imbot.message.add`, que o Bitrix recusa com `CANCELED` nesse cenário).

## What Changes

- O webhook da Z-API (`ReceivedCallback`) passa a reconhecer o evento de reação (`reaction` com `referencedMessage.messageId`) e a tratá-lo como reação, não como mensagem: ele não gera mensagem nova no canal aberto.
- A reação é replicada no Bitrix na mensagem correspondente, pelo bot do ThinkZap (`imbot.v2.Chat.Message.Reaction.add`).
- O vínculo vem de `ThinkzapMessage`: `providerMessageId` (id da mensagem reagida no WhatsApp) → `bitrixMessageId`.
- O emoji do WhatsApp é mapeado para o conjunto fixo de códigos que o Bitrix aceita; emoji sem equivalente é ignorado com log.
- Trocar a reação substitui a anterior; reação vazia (o contato removeu) chama `Reaction.delete`. Para isso, o último código aplicado no Bitrix passa a ser guardado na própria linha da mensagem (coluna nova, nula por padrão).
- Todo desfecho "não replicou" (mensagem sem `bitrixMessageId`, mensagem desconhecida, emoji sem mapa, grupo, recusa do Bitrix) termina o job **sem falha** e deixa linha na aba Logs do job, para não parecer mensagem perdida.
- Fora desta change: linha oficial (HubMessage), reação em grupo, reação feita pelo próprio aparelho (`fromMe`), e reação do operador no Bitrix indo para o WhatsApp.

## Capabilities

### New Capabilities
- `thinkzap/reacao-mensagem-whatsapp`: replicação, no chat do canal aberto do Bitrix24, da reação que o contato faz a uma mensagem no WhatsApp (linha Z-API, conversa 1:1): troca, remoção, mapeamento de emoji e casos em que a reação não é replicada.

### Modified Capabilities
<!-- Nenhuma: nenhum requisito de spec existente muda. -->

## Impact

- `api/src/shared/infra/handlers/z-api/` — `z-api.d.ts` (`reaction` passa a opcional: só existe em evento de reação) e `received-message.handler.ts` (roteia o evento de reação).
- `api/src/modules/thinkzap/application/` — caso de uso novo para a reação, mais o mapa de emoji → código do Bitrix; `process-z-api-inbound-message.use-case.ts` só precisa **não** receber o evento de reação.
- `api/src/modules/thinkzap/infra/persistence/` — `PrismaThinkzapMessageRepository` ganha leitura/gravação do código de reação.
- `api/prisma/schema.prisma` + **migration nova** — coluna nullable em `core_thinkerszap_messages` (tabela do ThinkZap com dados reais; `ADD COLUMN` nulo, sem backfill).
- Bitrix: usa `imbot.v2.Chat.Message.Reaction.add/delete`, scope `imbot`, que o app já tem (registra e usa o bot v2). Chamadas passam por `bitrix-limits`, como o resto.
- Sem mudança de env nem de fila: reaproveita a fila de entrada do ThinkZap e o worker existente.
- Limitação conhecida: o `bitrixMessageId` de mensagem **recebida** é a heurística `im.dialog.get → last_message_id` e pode estar nulo ou trocado; reação a mensagem do operador é precisa, a de mensagem recebida é "melhor esforço". Widget e robôs não gravam `bitrixMessageId`, então a reação a essas mensagens não é replicada.
