---
category: integration
audience: suporte
summary: O bot não conseguiu sair do chat depois de transferir a conversa para o atendimento humano.
---
# thinkzap.bot.leave_failed

## O que significa
O bot transferiu a conversa para a loja ou o atendente e, em seguida, tentou sair do chat no Bitrix24, mas o pedido foi recusado. **A transferência foi feita**: o atendimento humano não é afetado. O bot só continua como participante do chat, calado.

## Causa provável
- **Permissão do bot no chat**: o Bitrix24 só deixa o bot sair se ele for administrador do chat.
- **Bot já fora do chat**: alguém o removeu antes.
- **Instabilidade momentânea**: o Bitrix24 não respondeu na hora.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.bot.leave_failed` e anote o `chatId`.
3. Abra a conversa no Bitrix24 e veja se o bot ainda aparece entre os participantes.

## Como resolver
1. Nenhuma ação imediata é necessária: o bot fica calado depois da transferência e o contato é atendido normalmente.
2. Se o cliente reclamar de o menu do bot reaparecer depois da transferência, trate como outro problema (o bot recebendo mensagens após a transferência) e escale.

## Quando escalar
Escale se o aviso aparecer em praticamente toda transferência: o Bitrix24 pode ter mudado a regra de saída do bot. Acione a equipe de desenvolvimento anexando: `traceKey`, `código de erro: thinkzap.bot.leave_failed`, `chatId`, domínio/portal do parceiro, horário do evento e a mensagem devolvida pelo Bitrix24.
