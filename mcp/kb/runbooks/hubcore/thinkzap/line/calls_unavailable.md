---
category: validation
audience: suporte
summary: As ligações ainda não estão liberadas neste ambiente.
---
# thinkzap.line.calls_unavailable

## O que significa
O parceiro tentou ativar as ligações, mas o recurso ainda não foi liberado. Nada foi gravado. Não é falha técnica.

## Causa provável
- **Liberação gradual**: o recurso é habilitado por ambiente.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.line.calls_unavailable`.

## Como resolver
1. Explique que o recurso ainda não está disponível.
2. Registre o interesse com o domínio do parceiro.

## Quando escalar
Se o recurso já deveria estar disponível, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: thinkzap.line.calls_unavailable`, domínio do parceiro e o horário do evento.
