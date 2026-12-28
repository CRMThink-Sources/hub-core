---
category: config
audience: suporte
summary: O número de WhatsApp escolhido não existe na org do Genesys da credencial.
---
# genesys.whatsapp.integration_not_found

## O que significa
Ao salvar a configuração, o app confere no Genesys se o número de WhatsApp escolhido pertence à org da credencial. O número informado não foi encontrado lá.

## Causa provável
- **Credencial de outra org**: o client id é de uma org diferente da que tem o número.
- **Número removido**: a integração de WhatsApp foi apagada ou recriada no Genesys depois que a tela foi aberta.

## Como verificar
1. Na tela de configuração, confira o nome da org mostrado depois da validação da credencial.
2. Recarregue a tela e veja se o número aparece na lista.

## Como resolver
1. Recarregue a tela de configuração e escolha um número da lista.
2. Se a lista não traz o número esperado, confira com o parceiro se a credencial é da org certa.

## Quando escalar
Se o número aparece no Genesys mas não na lista, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.whatsapp.integration_not_found` e domínio do parceiro.
