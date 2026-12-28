---
category: validation
audience: suporte
summary: Ligações ativadas sem nenhum atendente escolhido.
---
# thinkzap.line.calls_without_agent

## O que significa
O parceiro tentou ativar as ligações da linha sem escolher quem atende. Nada foi gravado. Não é falha técnica.

## Causa provável
- **Lista vazia**: nenhum usuário foi selecionado como atendente.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.line.calls_without_agent`.

## Como resolver
1. Peça ao parceiro para escolher ao menos um atendente nas configurações de ligações e salvar de novo.

## Quando escalar
Se o recurso já deveria estar disponível, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: thinkzap.line.calls_without_agent`, domínio do parceiro e o horário do evento.
