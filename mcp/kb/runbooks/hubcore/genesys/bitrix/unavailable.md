---
category: integration
audience: suporte
summary: O Bitrix24 não respondeu (instável ou com limite de requisições) quando o app foi conferir o card; nada foi registrado nem enviado.
---
# genesys.bitrix.unavailable

## O que significa
Antes de registrar uma ligação, abrir uma gravação ou enviar um WhatsApp, o app lê o card no Bitrix24 com o usuário que está usando a aba. Desta vez o Bitrix24 não respondeu a tempo ou recusou por excesso de pedidos. Não é falta de permissão: o app só não conseguiu conferir.

## Causa provável
- **Limite de pedidos do Bitrix24**: muitos pedidos ao portal no mesmo momento (integrações, automações).
- **Instabilidade do Bitrix24**: o portal respondeu com erro interno ou demorou demais.

## Como verificar
1. Peça ao usuário para esperar alguns segundos e tentar de novo.
2. Veja se outros apps do mesmo portal estão com lentidão ou erro no mesmo horário.

## Como resolver
1. Tentar de novo depois de alguns segundos costuma resolver.
2. Se o portal estiver com instabilidade geral, aguarde a normalização do Bitrix24.

## Quando escalar
Se o erro se repete por mais de alguns minutos com o portal funcionando normalmente, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.bitrix.unavailable` e domínio do parceiro.
