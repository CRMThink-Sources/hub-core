---
category: validation
audience: suporte
summary: O Bitrix24 não confirmou o usuário ao liberar as ligações.
---
# thinkzap.call.identity_unconfirmed

## O que significa
A sessão do usuário no Bitrix24 não pôde ser confirmada, então nenhuma ligação foi liberada.

## Causa provável
- **Configuração ou sessão**: veja os passos abaixo.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.call.identity_unconfirmed`.

## Como resolver
1. Peça ao usuário para recarregar o Bitrix24.
2. Se persistir, sair e entrar de novo.

## Quando escalar
Se os passos não resolverem, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: thinkzap.call.identity_unconfirmed`, domínio do parceiro e o horário do evento.
