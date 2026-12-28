---
category: integration
audience: suporte
summary: O Genesys respondeu com erro a um pedido do CRMThink e a operação não foi concluída.
---
# genesys.api.request_failed

## O que significa
O CRMThink pediu algo ao Genesys — os dados de uma conversa, a gravação, o resumo — e o Genesys respondeu com erro. A operação não foi concluída, então o que deveria aparecer no card do Bitrix24 não apareceu.

## Causa provável
- **Instabilidade momentânea do Genesys**: falha temporária do lado deles derruba o pedido mesmo com tudo configurado certo.
- **Região configurada errada**: o pedido sai para a nuvem errada e não encontra a org.
- **Limite de requisições atingido**: o Genesys limita chamadas por período e recusa o excedente.
- **A conversa não existe mais**: se a política de retenção da org já apagou o registro, não há o que devolver.

## Como verificar
1. Na tela de Logs do app genesys, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: genesys.api.request_failed`.
3. Leia o status e a mensagem que o Genesys devolveu na mesma linha do log. É esse texto que separa instabilidade de configuração, e ele guia todo o resto.

## Como resolver
1. Comece pelo status e pela mensagem no log, porque cada causa pede uma ação diferente e sem isso você agiria no escuro.
2. Se indicar instabilidade ou limite, aguarde e peça ao parceiro para conferir o card mais tarde — o conector tenta de novo.
3. Se indicar que a org não foi encontrada, confira a região na tela de configuração, já que a credencial certa na região errada falha exatamente assim.
4. Se for uma conversa antiga, confirme com o parceiro a política de retenção da org dele no Genesys, porque o que foi apagado lá não pode ser recuperado aqui.

## Quando escalar
Se o erro se repetir para conversas recentes, com região correta e sem sinal de instabilidade, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.api.request_failed`, domínio do parceiro, o horário do evento e o status/mensagem que o Genesys retornou.
