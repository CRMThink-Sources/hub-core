---
category: validation
audience: suporte
summary: O envio de WhatsApp foi recusado porque o número escolhido não é um telefone do card.
---
# genesys.whatsapp.number_not_in_card

## O que significa
A aba "Genesys - WhatsApp" só envia template para um telefone cadastrado no card. Num negócio, valem os telefones do contato e da empresa dele. Isso impede envio pelo número oficial da empresa para números que não são de clientes do CRM.

## Causa provável
- **Telefone apagado ou alterado**: o número foi tirado do card depois que a aba carregou.
- **Negócio com outro contato**: o número é de um contato do negócio que não é o contato principal.

## Como verificar
1. Recarregue a aba e veja se o número continua na lista de telefones.
2. Num negócio, confira o contato principal e a empresa ligados a ele.

## Como resolver
1. Cadastre o número no card (ou no contato/empresa do negócio).
2. Recarregue a aba e envie de novo.

## Quando escalar
Se o número aparece na lista da aba e o envio é recusado mesmo assim, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.whatsapp.number_not_in_card`, domínio do parceiro e o número.
