---
category: validation
audience: suporte
summary: O template escolhido não está mais cadastrado no Genesys como resposta pronta de WhatsApp.
---
# genesys.whatsapp.template_not_found

## O que significa
No Genesys, cada template de WhatsApp é cadastrado como uma resposta pronta. O template escolhido na aba não foi encontrado entre as respostas prontas da org na hora do envio.

## Causa provável
- **Template apagado ou movido**: alguém removeu a resposta pronta no Genesys com a aba aberta.
- **Biblioteca sem acesso**: a função do OAuth client não lê a biblioteca onde o template está.

## Como verificar
1. Na tela de Logs do app genesys, filtre pelo `traceKey` do ticket e confirme o código de erro.
2. Recarregue a aba de WhatsApp e veja se o template aparece na lista.

## Como resolver
1. Peça para recarregar a aba e escolher o template de novo.
2. Se ele sumiu da lista, peça ao parceiro para conferir o cadastro da resposta pronta no Genesys e as permissões de leitura de respostas prontas.

## Quando escalar
Se o template aparece na lista e o erro continua, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.whatsapp.template_not_found` e o nome do template.
