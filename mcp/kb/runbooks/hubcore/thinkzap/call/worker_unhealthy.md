---
category: integration
audience: suporte
summary: O Bitrix relatou falha na página que recebe as ligações.
---
# thinkzap.call.worker_unhealthy

## O que significa
A página que roda escondida no Bitrix demorou ou falhou. Se repetir, o Bitrix a remove e as ligações param de tocar.

## Causa provável
- **Front lento ou fora do ar**.
- **Rede do usuário**.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.call.worker_unhealthy` e veja a mensagem registrada.

## Como resolver
1. Confirme que o aplicativo abre normalmente.
2. Se as ligações pararam para todos, acione o desenvolvimento para registrar a página de novo.

## Quando escalar
Se continuar, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: thinkzap.call.worker_unhealthy`, domínio do parceiro e o horário.
