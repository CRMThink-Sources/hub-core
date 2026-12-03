---
category: validation
audience: suporte
summary: A importação usa recurso do plano Premium e o portal não tem assinatura ativa, então não rodou.
---
# importsheet.run.premium_required

## O que significa
A importação foi configurada com um recurso do plano Premium: destino SPA (processo inteligente), Tarefas ou Livefeed, ou campos enviados para contato e empresa vinculados. Na hora de rodar, o portal (o Bitrix24 do cliente final) não tinha assinatura Premium ativa, então a importação parou antes de gravar a próxima parte no CRM (numa importação longa, as partes anteriores já podem ter sido gravadas). Se ela era agendada, continua ativa, mas não dispara sozinha até o portal assinar. A configuração continua salva e volta a funcionar quando o portal assinar.

## Causa provável
- **Assinatura encerrada**: a importação foi criada com o plano Premium ativo e depois a assinatura foi cancelada ou terminou.
- **Importação antiga**: a importação foi criada antes de esses recursos virarem Premium.

## Como verificar
1. Na tela de Logs do app importsheet, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: importsheet.run.premium_required`.
3. Peça ao parceiro para abrir a tela Pagamentos do app e dizer o que aparece em "Plano atual".

## Como resolver
1. Se o plano atual for Gratuito ou Cancelada: o cliente pode assinar pela tela Pagamentos e rodar a importação de novo (se era agendada, ela volta a disparar no próximo horário, sem precisar reativar), ou editar a importação para um destino grátis (Lead, Negócio, Contato ou Empresa) e sem campos de contato ou empresa vinculados.
2. Se o cliente acabou de assinar: peça para aguardar alguns minutos, recarregar a tela Pagamentos até o plano aparecer como Ativa e rodar de novo.

## Quando escalar
Se a tela Pagamentos mostra o plano Premium como Ativa e a importação continua parando com este erro, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: importsheet.run.premium_required`, domínio do parceiro, id da importação e horário.
