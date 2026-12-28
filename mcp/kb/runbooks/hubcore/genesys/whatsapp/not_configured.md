---
category: config
audience: suporte
summary: O envio de WhatsApp não está configurado: falta a credencial de servidor ou o número remetente.
---
# genesys.whatsapp.not_configured

## O que significa
A aba "Genesys - WhatsApp" envia mensagens a partir do servidor do CRMThink, e para isso precisa de duas coisas na tela de configuração do app: o client id e o secret de um OAuth client do tipo Client Credentials, e o número de WhatsApp que vai remeter as mensagens. Uma delas está faltando.

## Causa provável
- **Instalação só com softphone**: a org usa só a aba de ligação, que não precisa de credencial de servidor.
- **Número remetente não escolhido**: a credencial foi salva, mas ninguém escolheu o número de WhatsApp.

## Como verificar
1. Abra a tela de configuração do app Genesys no portal do parceiro.
2. Veja se a credencial de servidor aparece como validada e se há um número de WhatsApp selecionado.

## Como resolver
1. Preencha client id e secret e salve; o app confere a credencial no Genesys.
2. Escolha o número de WhatsApp na lista e salve.
3. Recarregue a aba de WhatsApp no card.

## Quando escalar
Se a credencial e o número estão salvos e o erro continua, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.whatsapp.not_configured` e domínio do parceiro.
