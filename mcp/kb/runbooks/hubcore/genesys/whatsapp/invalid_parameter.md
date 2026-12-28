---
category: validation
audience: suporte
summary: Alguma variável do template está vazia ou tem quebra de linha, tabulação ou espaços demais, o que o WhatsApp recusa.
---
# genesys.whatsapp.invalid_parameter

## O que significa
Os templates têm campos variáveis, como o nome do cliente. O WhatsApp exige todos preenchidos e não aceita quebra de linha, tabulação ou mais de 4 espaços seguidos. O app barrou o envio antes de chegar ao Genesys.

## Causa provável
- **Campo vazio**: o card não tinha o dado e ninguém preencheu na aba.
- **Texto colado com quebra de linha**: valor copiado de outro lugar levou uma quebra junto.

## Como verificar
1. Peça ao usuário um print da aba de WhatsApp com as variáveis preenchidas.

## Como resolver
1. Preencha todas as variáveis com texto em uma linha só e envie de novo.

## Quando escalar
Se as variáveis estão corretas e o erro continua, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.whatsapp.invalid_parameter` e o print.
