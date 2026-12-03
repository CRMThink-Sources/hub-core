---
category: validation
audience: suporte
summary: Tentaram usar um recurso do plano Premium do ImportSheet sem assinatura ativa no portal.
---
# importsheet.premium.required

## O que significa
O app ImportSheet tem uma parte gratuita e uma parte Premium. São Premium: o agendamento automático (por horas ou dias da semana), os destinos SPA (processos inteligentes), Tarefas e Livefeed, o envio de campos para contato e empresa vinculados, o reprocessamento de linhas com erro e as notificações de erro. Este erro aparece quando alguém tenta salvar uma importação, reprocessar linhas ou salvar as notificações usando um desses recursos, mas o portal (o Bitrix24 do cliente final) não tem assinatura Premium ativa. O CRMThink recusa a ação para não gravar um recurso que o portal não contratou.

## Causa provável
- **Portal sem assinatura** (mais comum): o cliente usa o plano gratuito e tentou ligar um recurso Premium.
- **Assinatura encerrada**: a assinatura existia, mas foi cancelada ou terminou, então o portal voltou ao plano gratuito.
- **Pagamento ainda sendo confirmado**: o cliente acabou de assinar e salvou antes de a confirmação do pagamento chegar.

## Como verificar
1. Na tela de Logs do app importsheet, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: importsheet.premium.required`.
3. Peça ao parceiro para abrir a tela Pagamentos do app no portal do cliente e dizer o que aparece em "Plano atual" (Gratuito, ou o nome do plano com o status).

## Como resolver
1. Se o plano atual for Gratuito: explique que o recurso é do plano Premium. O cliente pode assinar pela tela Pagamentos do próprio app, ou salvar a importação sem o recurso (importação manual, destino Lead/Negócio/Contato/Empresa, sem campos de contato ou empresa vinculados).
2. Se o cliente acabou de assinar: peça para aguardar alguns minutos, recarregar a tela Pagamentos até o plano aparecer como Ativa, e então tentar de novo.
3. Se o plano aparecer como Cancelada: oriente o cliente a assinar de novo pela tela Pagamentos.

## Quando escalar
Se a tela Pagamentos mostra o plano Premium como Ativa e o erro continua, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: importsheet.premium.required`, domínio do parceiro, horário do evento e um print da tela Pagamentos.
