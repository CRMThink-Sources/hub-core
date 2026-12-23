---
category: validation
audience: suporte
summary: O usuário tentou usar ligações de uma linha que não atende.
---
# thinkzap.call.line_denied

## O que significa
O usuário não está entre os atendentes da linha, as ligações estão desligadas ou a assinatura está bloqueada.

## Causa provável
- **Configuração ou sessão**: veja os passos abaixo.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.call.line_denied`.

## Como resolver
1. Confira nas configurações da linha se as ligações estão ativas.
2. Confira se o usuário está entre os atendentes.
3. Confira se a assinatura está ativa.

## Quando escalar
Se os passos não resolverem, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: thinkzap.call.line_denied`, domínio do parceiro e o horário do evento.
