---
category: integration
audience: suporte
summary: A mensagem foi enviada, mas o Genesys não gravou os dados do disparo (campanha, CNPJ, responsável) na conversa.
---
# genesys.whatsapp.attributes_failed

## O que significa
Depois de enviar o template, o CRMThink grava no Genesys os dados do disparo, para o atendimento saber de onde veio a resposta do cliente. Essa gravação falhou. A mensagem em si saiu normalmente, e o conector tenta gravar os dados de novo por algum tempo.

## Causa provável
- **Instabilidade momentânea** do Genesys.
- **Permissão faltando**: a função do OAuth client não altera conversas de mensagem.

## Como verificar
1. Na tela de Logs, filtre pelo `traceKey` e veja se o mesmo disparo tem linhas posteriores sem erro.
2. Procure `genesys.auth.missing_permission` no mesmo fluxo.

## Como resolver
1. Se houver erro de permissão, siga o guia desse código.
2. Se foi pontual, não há ação: o conector tenta de novo sozinho.

## Quando escalar
Se todos os disparos ficam sem os dados, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.whatsapp.attributes_failed` e domínio do parceiro.
