---
category: integration
audience: suporte
summary: A linha desativada continua entre os números de saída do Bitrix.
---
# thinkzap.line.calls_unregistration_failed

## O que significa
As ligações da linha foram desativadas, mas o Bitrix não a removeu da lista de números de saída. Quem a escolher e clicar em um telefone não consegue ligar.

## Causa provável
- **Instabilidade do Bitrix**.
- **Permissão de telefonia** retirada do app.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.line.calls_unregistration_failed` e veja a mensagem registrada.

## Como resolver
1. Ative as ligações da linha e desative de novo.
2. Se o usuário ainda tiver a linha escolhida, peça para selecionar outro número de saída no Bitrix.

## Quando escalar
Se continuar, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: thinkzap.line.calls_unregistration_failed`, domínio do parceiro e o horário.
