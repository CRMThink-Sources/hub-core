---
category: integration
audience: suporte
summary: A gravação de uma ligação não foi anexada no Bitrix.
---
# thinkzap.call.recording_failed

## O que significa
A ligação aconteceu, mas o áudio não entrou na ligação registrada no Bitrix.

## Causa provável
- **Permissão de telefonia** não concedida ao app.
- **Disco do Bitrix** cheio ou indisponível.
- **Instabilidade** do Bitrix ou link da gravação vencido.

## Como verificar
1. Na tela de Logs do app thinkzap, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: thinkzap.call.recording_failed` e veja o motivo registrado.

## Como resolver
1. O sistema tenta de novo sozinho por cerca de 1 hora.
2. Peça a um administrador para reautorizar o app e conferir o espaço em disco do portal.
3. Faça uma nova ligação de teste.

## Quando escalar
Se continuar, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: thinkzap.call.recording_failed`, domínio do parceiro e o horário da ligação.
