---
category: integration
audience: suporte
summary: A instalação seguiu sem registrar as ligações.
---
# thinkzap.install.calls_bind_failed

## O que significa
O ThinkZap foi instalado normalmente, mas as ligações não funcionam neste portal: a página de fundo ou o evento do clique não foram registrados.

## Causa provável
- **Permissão de telefonia** não concedida.
- **Outra página de fundo** do app já registrada em outro endereço.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.install.calls_bind_failed` e veja a mensagem registrada.

## Como resolver
1. Peça a um administrador para reautorizar o app no portal.
2. Reinstale o app.

## Quando escalar
Se continuar, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: thinkzap.install.calls_bind_failed`, domínio do parceiro e o horário.
