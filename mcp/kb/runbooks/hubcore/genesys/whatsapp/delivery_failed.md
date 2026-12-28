---
category: integration
audience: suporte
summary: O Genesys aceitou o envio, mas o WhatsApp não entregou a mensagem.
---
# genesys.whatsapp.delivery_failed

## O que significa
O envio saiu do CRMThink e o Genesys aceitou, mas o WhatsApp informou que não entregou. O motivo dado pelo WhatsApp fica na atividade do card, no campo "Motivo da falha".

## Causa provável
- **Número sem WhatsApp** ou bloqueado.
- **Conta do número remetente com restrição** na Meta.
- **Limite de envio da Meta** atingido para o número remetente.

## Como verificar
1. Na atividade do card, leia o motivo da falha.
2. Na tela de Logs, filtre pelo `traceKey` e confirme o código de erro.

## Como resolver
1. Se o motivo indicar número sem WhatsApp, confirme o telefone com o cliente por outro canal.
2. Se indicar restrição ou limite da conta, o parceiro precisa verificar a conta no WhatsApp Manager.

## Quando escalar
Se o motivo não for claro, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.whatsapp.delivery_failed`, o motivo mostrado na atividade e o horário.
