---
category: validation
audience: suporte
summary: O Genesys recusou o telefone de destino como número de WhatsApp.
---
# genesys.whatsapp.invalid_address

## O que significa
O envio usa o telefone no formato 55 + DDD + número, só com dígitos. O telefone do card não pôde ser convertido nesse formato, ou o Genesys recusou o resultado.

## Causa provável
- **Telefone incompleto no card**: falta o DDD ou dígitos.
- **Número estrangeiro**: o envio por esta aba assume número brasileiro.

## Como verificar
1. Abra o card e confira o telefone escolhido na aba.

## Como resolver
1. Corrija o telefone no card (DDD + número) e envie de novo.

## Quando escalar
Se o telefone está completo e o erro continua, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.whatsapp.invalid_address` e o telefone.
