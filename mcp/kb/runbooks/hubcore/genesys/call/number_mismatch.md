---
category: validation
audience: suporte
summary: A ligação não foi registrada porque o número dela não é um telefone do card aberto.
---
# genesys.call.number_mismatch

## O que significa
A aba "Genesys - Ligação" só registra uma ligação no card quando o número da ligação é um dos telefones do card. Num negócio, valem os telefones do contato e da empresa dele. Isso evita que a ligação de um cliente, com tabulação e gravação, apareça no card de outro.

## Causa provável
- **Ligação de outro cliente**: o agente atendeu uma ligação da fila com o card de outra pessoa aberto.
- **Telefone não cadastrado**: o cliente ligou de um número que ainda não está no card.
- **Negócio com outro contato**: o número é de um contato do negócio que não é o contato principal.

## Como verificar
1. Compare o número da ligação com os telefones do card.
2. Num negócio, confira o contato principal e a empresa ligados a ele.

## Como resolver
1. Se o número é do cliente, cadastre o telefone no card (ou no contato do negócio). As próximas ligações desse número serão registradas.
2. Se a ligação era de outro cliente, abra o card dele para as próximas ligações.

## Quando escalar
Se o número está no card e a ligação mesmo assim não é registrada, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.call.number_mismatch`, domínio do parceiro e o número da ligação.
