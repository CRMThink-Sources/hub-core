---
category: integration
audience: suporte
summary: O WhatsApp recusou a mensagem porque o template não está aprovado na Meta com esse nome e idioma.
---
# genesys.whatsapp.template_not_approved

## O que significa
O Genesys aceita o envio de qualquer template cadastrado nele, mas quem aprova é a Meta (WhatsApp Manager). A Meta respondeu que não existe template aprovado com esse nome e idioma na conta do número remetente, e a mensagem não foi entregue. A atividade no card aparece como "Não entregue".

## Causa provável
- **Template ainda em análise ou reprovado** na Meta.
- **Nome diferente**: o nome no Genesys não é idêntico ao da Meta.
- **Idioma diferente**: cadastrado em outro idioma que não Portuguese (BR).

## Como verificar
1. Na atividade do card, leia o motivo da falha.
2. Peça ao parceiro para abrir o WhatsApp Manager e procurar o template pelo nome mostrado na atividade.

## Como resolver
1. O parceiro aprova o template na Meta, ou corrige nome e idioma no cadastro do Genesys para ficarem idênticos aos da Meta.
2. Depois disso, envie de novo pela aba.

## Quando escalar
Se o template está aprovado com nome e idioma idênticos e a falha continua, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.whatsapp.template_not_approved`, nome do template e horário.
