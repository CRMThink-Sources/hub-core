---
category: integration
audience: suporte
summary: O Bitrix não aceitou registrar a linha como número de saída.
---
# thinkzap.line.calls_registration_failed

## O que significa
Ao ativar as ligações de uma linha, o Bitrix recusou o registro dela na telefonia. A opção continua desligada e nada foi gravado.

## Causa provável
- **Permissão de telefonia**: o app foi instalado antes de pedir a permissão e não foi reautorizado.
- **Plano do Bitrix**: o portal não libera a integração de telefonia.
- **Instabilidade do Bitrix**.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.line.calls_registration_failed` e veja a mensagem devolvida pelo Bitrix.

## Como resolver
1. Peça a um administrador para reautorizar o app no portal.
2. Volte à aba Ligações da linha e salve de novo.

## Quando escalar
Se continuar depois da reautorização, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: thinkzap.line.calls_registration_failed`, domínio do parceiro e o nome da linha.
