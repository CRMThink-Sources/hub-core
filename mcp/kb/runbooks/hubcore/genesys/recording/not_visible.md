---
category: auth
audience: suporte
summary: O usuário tentou ouvir a gravação de uma ligação registrada num card que ele não pode ver no CRM.
---
# genesys.recording.not_visible

## O que significa
A gravação de uma ligação do Genesys só abre para quem enxerga, no CRM do Bitrix24, o card onde a ligação foi registrada. Antes de mostrar o áudio, o app confere isso com as permissões do próprio usuário.

## Causa provável
- **Sem permissão no card**: as permissões de CRM do usuário não dão acesso ao card onde a ligação foi registrada.
- **Link aberto fora do card**: o endereço do player foi copiado e aberto fora do Bitrix24, então o app não conseguiu confirmar quem é o usuário.
- **Ligação não registrada**: a ligação não tem atividade em nenhum card deste portal.

## Como verificar
1. Peça ao usuário para abrir o card e clicar em "Ouvir gravação" na atividade da ligação.
2. Confira se um administrador do portal consegue ouvir a mesma gravação pelo mesmo caminho.

## Como resolver
1. Se o administrador ouve e o usuário não, ajuste as permissões de CRM do usuário no Bitrix24, se ele deve ter acesso ao card.
2. Se ninguém ouve, verifique se a ligação aparece como atividade no card.

## Quando escalar
Se o usuário vê o card, abre pelo link da atividade e mesmo assim recebe esse erro, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.recording.not_visible` e domínio do parceiro.
