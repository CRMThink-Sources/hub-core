---
category: auth
audience: suporte
summary: O app não conseguiu confirmar, com o usuário do Bitrix24, que ele tem acesso ao card onde quis registrar a ligação ou enviar o WhatsApp.
---
# genesys.card.not_visible

## O que significa
Antes de registrar uma ligação ou enviar um WhatsApp, o app lê o card usando o próprio usuário do Bitrix24. Assim, ninguém registra nem envia nada em card que não pode ver. Desta vez o Bitrix24 não devolveu o card para esse usuário.

## Causa provável
- **Sem permissão no card**: as permissões de CRM do usuário não dão acesso a esse card.
- **Aba aberta há muito tempo**: a autorização do usuário venceu e não foi renovada.
- **Card apagado**: o card foi removido depois que a aba foi aberta.

## Como verificar
1. Peça ao usuário para recarregar o card e tentar de novo.
2. Confira se o usuário consegue abrir esse card normalmente no CRM.

## Como resolver
1. Se o problema era a aba aberta há muito tempo, recarregar resolve.
2. Se o usuário não abre o card no CRM, ajuste as permissões de CRM dele, se ele deve ter acesso.

## Quando escalar
Se o usuário abre o card no CRM, recarrega a aba e o erro continua, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.card.not_visible` e domínio do parceiro.
