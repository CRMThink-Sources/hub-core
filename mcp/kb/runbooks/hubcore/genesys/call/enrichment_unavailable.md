---
category: integration
audience: suporte
summary: O Genesys não devolveu os detalhes da ligação a tempo, então o card ficou só com os dados básicos.
---
# genesys.call.enrichment_unavailable

## O que significa
Depois de cada ligação o CRMThink cria o registro no card do Bitrix24 na hora e, em seguida, volta ao Genesys para completar o registro com agente, fila, tempos, tabulação e qualidade do áudio. Durante cerca de meia hora o conector tentou várias vezes e o Genesys nunca devolveu esses detalhes. O registro básico (número e id da conversa) continua no card; só os detalhes ficaram de fora.

## Causa provável
- **Conversa não encontrada no Genesys**: o id não existe na org configurada, por exemplo porque a região ou a credencial apontam para outra org.
- **Credencial sem acesso aos detalhes**: a função atribuída ao OAuth client lê a org, mas não lê conversas ou analytics.
- **Processamento atrasado do lado do Genesys**: em momentos de instabilidade, os detalhes da conversa demoram mais que o tempo de espera do conector.

## Como verificar
1. Na tela de Logs do app genesys, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: genesys.call.enrichment_unavailable` e anote o `conversationId` da mesma linha.
3. Procure, no mesmo `traceKey`, linhas anteriores com `genesys.auth.missing_permission` ou `genesys.api.request_failed`: elas indicam permissão ou instabilidade, e mudam a resolução.

## Como resolver
1. Se houver `genesys.auth.missing_permission` no mesmo fluxo, siga o guia desse código: o parceiro precisa ampliar a função do OAuth client no Genesys.
2. Peça ao parceiro para conferir, no Genesys, se a conversa com aquele id existe na org dele. Se não existir, confira a região e a credencial na tela de configuração do app, porque elas podem estar apontando para outra org.
3. Se a conversa existe e não há erro de permissão, trate como atraso pontual do Genesys: ligações seguintes devem chegar completas.

## Quando escalar
Se várias ligações recentes da mesma instalação ficarem sem detalhes, com credencial e região corretas, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.call.enrichment_unavailable`, domínio do parceiro, `conversationId` e horário da ligação.
