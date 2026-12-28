---
category: auth
audience: suporte
summary: O Genesys recusou o client id e o secret informados na tela de configuração.
---
# genesys.auth.invalid_credentials

## O que significa
Para ler as conversas do Genesys, o CRMThink precisa se autenticar na conta (org) do parceiro no Genesys Cloud. Quem autoriza isso é um par de credenciais — o client id e o client secret — que o parceiro cria no Genesys e cola na tela de configuração do app. Desta vez o Genesys recusou esse par, então nenhuma conversa será lida até a credencial ser corrigida.

## Causa provável
- **Client id ou secret digitado errado**: o secret só aparece uma vez na tela do Genesys, então é comum vir incompleto ou com espaço no fim.
- **Região errada**: o Genesys tem nuvens separadas por região, e a credencial de uma não vale na outra. Uma org brasileira usa `sae1.pure.cloud`; apontar para outra região recusa uma credencial que está correta.
- **Tipo de client errado**: o par precisa ser de um OAuth client do tipo **Client Credentials**. Outros tipos (Code Authorization, Implicit) não funcionam nesse fluxo.
- **Credencial revogada ou client apagado** no painel do Genesys.

## Como verificar
1. Na tela de Logs do app genesys, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: genesys.auth.invalid_credentials`.
3. Pergunte ao parceiro qual região a org dele usa e compare com a que está na tela de configuração — é a causa mais comum e a mais difícil de perceber, porque a credencial parece certa.

## Como resolver
1. Peça ao parceiro para conferir a região no endereço que ele usa para entrar no Genesys, porque é ela que decide em qual nuvem a credencial é validada.
2. Oriente-o a abrir o OAuth client no Genesys (Admin > Integrações > OAuth) e confirmar que o tipo é **Client Credentials**, já que os outros tipos não autenticam assim.
3. Peça para gerar um secret novo e colar os dois valores de novo na tela de configuração — o secret não é recuperável, só substituível.
4. Salvar na tela revalida contra o Genesys na hora, então o próprio parceiro vê se passou.

## Quando escalar
Se a região estiver certa, o client for do tipo Client Credentials e um secret novo continuar sendo recusado, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.auth.invalid_credentials`, domínio do parceiro, a região informada e o horário do evento.
