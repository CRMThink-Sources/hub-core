---
category: integration
audience: suporte
summary: A Z-API não entregou a autorização para as ligações da linha.
---
# thinkzap.zapi.call_token_failed

## O que significa
O app pediu à Z-API a autorização de chamada e não recebeu. As ligações da linha ficam indisponíveis até funcionar.

## Causa provável
- **Configuração ou sessão**: veja os passos abaixo.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.zapi.call_token_failed`.

## Como resolver
1. Confira se a linha está conectada.
2. Confirme que as ligações estão liberadas na linha.
3. Peça para recarregar o Bitrix24.

## Quando escalar
Se os passos não resolverem, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: thinkzap.zapi.call_token_failed`, domínio do parceiro e o horário do evento.
