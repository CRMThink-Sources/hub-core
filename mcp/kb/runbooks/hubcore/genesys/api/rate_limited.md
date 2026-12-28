---
category: integration
audience: suporte
summary: O Genesys pediu para o CRMThink esperar: muitos pedidos em pouco tempo.
---
# genesys.api.rate_limited

## O que significa
O Genesys limita quantos pedidos cada credencial pode fazer por minuto. O conector passou desse limite e o Genesys recusou o pedido, pedindo para tentar mais tarde.

## Causa provável
- **Vários envios seguidos**: muitos usuários disparando WhatsApp ou abrindo a aba ao mesmo tempo.
- **Credencial compartilhada**: outra integração da org usa o mesmo OAuth client e consome a mesma cota.

## Como verificar
1. Na tela de Logs do app genesys, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: genesys.api.rate_limited` e veja quantas linhas com o mesmo código aparecem no mesmo minuto.

## Como resolver
1. Peça para tentar de novo depois de alguns segundos: o limite libera sozinho.
2. Se acontecer todo dia, peça ao parceiro para criar um OAuth client só para o CRMThink no Genesys.

## Quando escalar
Se o erro aparecer com poucos envios e credencial exclusiva, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.api.rate_limited`, domínio do parceiro e horário.
