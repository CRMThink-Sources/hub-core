---
category: integration
audience: dev
stub: true
summary: O Genesys respondeu 200 na autenticação, mas sem `access_token` no corpo.
---
# genesys.auth.token_missing

## Direção (dev)
- **Causa provável:** Resposta 200 do `/oauth/token` sem o campo `access_token`. Não é credencial inválida — esse caso volta 400/401 e cai em `genesys.auth.invalid_credentials`. Costuma ser client desativado durante a requisição, ou resposta truncada por proxy no meio do caminho.
- **Investigar:** Conferir no log o status e o corpo que a plataforma devolveu, e se a região usada é mesmo a da org — região errada normalmente dá 401, mas um host inexistente atrás de proxy corporativo pode devolver 200 com corpo de outro serviço.
