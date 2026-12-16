---
category: validation
audience: dev
stub: true
summary: A sessão não trouxe a instalação (appId + domainId).
---
# genesys.app.context_missing

## Direção (dev)
- **Causa provável:** O app foi aberto fora do iframe do portal, ou o JWT da sessão expirou/veio sem `appId`/`domainId`. Também aparece quando o par (appCode, domínio) não resolve uma linha em `core_apps` — instalação removida, ou portal instalado com outro appCode.
- **Investigar:** Conferir na linha de log se `domain` e `appId` chegaram. Sem os dois não há como escopar a credencial da org, e a requisição é recusada antes de qualquer chamada ao Genesys.
