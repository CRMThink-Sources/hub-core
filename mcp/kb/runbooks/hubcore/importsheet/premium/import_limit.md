---
category: validation
audience: suporte
summary: O portal está no plano gratuito e já tem o número máximo de importações cadastradas.
---
# importsheet.premium.import_limit

## O que significa
No plano gratuito do ImportSheet, cada portal (o Bitrix24 do cliente final) pode ter até 10 importações cadastradas (limite padrão; a equipe técnica pode ter configurado outro valor). Este erro aparece quando alguém tenta criar mais uma importação e o portal já chegou a esse limite sem assinatura Premium ativa. As importações que já existem continuam funcionando; só não é possível criar uma nova.

## Causa provável
- **Limite do plano gratuito atingido** (mais comum): o portal já tem 10 importações ou mais.
- **Assinatura encerrada**: o portal criou importações no Premium e depois a assinatura foi cancelada ou terminou.
- **Pagamento ainda sendo confirmado**: o cliente acabou de assinar e tentou criar a importação antes de a confirmação do pagamento chegar.

## Como verificar
1. Na tela de Logs do app importsheet, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: importsheet.premium.import_limit`.
3. Peça ao parceiro para contar as importações na lista do app e dizer o que aparece em "Plano atual" na tela Pagamentos.

## Como resolver
1. Se o plano atual for Gratuito: o cliente pode excluir uma importação que não usa mais e criar a nova, ou assinar o plano Premium pela tela Pagamentos para cadastrar sem limite.
2. Se o cliente acabou de assinar: peça para aguardar alguns minutos, recarregar a tela Pagamentos até o plano aparecer como Ativa e tentar de novo.

## Quando escalar
Se a tela Pagamentos mostra o plano Premium como Ativa e o erro continua, ou se o portal tem menos de 10 importações e mesmo assim recebe o erro, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: importsheet.premium.import_limit`, domínio do parceiro, horário do evento e quantas importações aparecem na lista.
