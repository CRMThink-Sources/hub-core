---
category: integration
audience: suporte
summary: O Bitrix não aceitou o registro de uma ligação.
---
# thinkzap.call.telephony_failed

## O que significa
Uma ligação aconteceu ou tocou, mas o Bitrix recusou um passo do registro na telefonia (abrir, esconder ou finalizar o cartão).

## Causa provável
- **Permissão de telefonia**: o app foi instalado antes de pedir a permissão e não foi reautorizado.
- **Plano do Bitrix**: o portal não libera a integração de telefonia.
- **Instabilidade do Bitrix**.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.call.telephony_failed` e veja a mensagem devolvida pelo Bitrix.

## Como resolver
1. Peça a um administrador para reautorizar o app no portal.
2. Faça uma nova ligação de teste.

## Quando escalar
Se continuar depois da reautorização, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: thinkzap.call.telephony_failed`, domínio do parceiro e o horário da ligação.
