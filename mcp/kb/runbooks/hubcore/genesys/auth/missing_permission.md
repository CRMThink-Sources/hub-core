---
category: auth
audience: suporte
summary: A credencial do Genesys é válida, mas a função atribuída a ela não dá acesso ao que o conector lê.
---
# genesys.auth.missing_permission

## O que significa
A credencial do parceiro foi aceita pelo Genesys — o client id e o secret estão certos. O que faltou foi permissão: no Genesys, uma credencial só enxerga o que a função (role) atribuída a ela permite, e por padrão ela nasce sem nenhuma. É diferente de credencial errada; aqui a porta abriu, mas as salas estão trancadas.

## Causa provável
- **Nenhuma função atribuída ao OAuth client**: é o caso mais comum, porque o Genesys não atribui nada automaticamente na criação.
- **Função atribuída sem as permissões que o conector usa**: ler conversa, ler gravação e consultar analytics são permissões separadas, e faltar uma já derruba a operação.

## Como verificar
1. Na tela de Logs do app genesys, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: genesys.auth.missing_permission`.
3. Peça ao parceiro para abrir o OAuth client no Genesys e olhar a aba de funções (roles) — se estiver vazia, a causa está achada.

## Como resolver
1. Oriente o parceiro a criar ou escolher uma função no Genesys com as permissões de conversa, gravação e analytics, porque é a função que define o que a credencial alcança.
2. Peça para atribuir essa função ao OAuth client do CRMThink, já que a permissão não vale enquanto não estiver ligada àquele client.
3. Peça para salvar de novo a tela de configuração no CRMThink, o que revalida o acesso e confirma que a permissão passou a valer.

## Quando escalar
Se a função existir, tiver as permissões e estiver atribuída ao client, e ainda assim o acesso for negado, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.auth.missing_permission`, domínio do parceiro, o nome da função atribuída e o horário do evento.
