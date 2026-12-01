---
category: validation
audience: suporte
summary: O portal não tem assinatura e já enviou o limite de documentos do mês do plano gratuito.
---
# clicksign.envelope.free_quota_exceeded

## O que significa
O plano gratuito do app permite enviar um número limitado de documentos para assinatura por mês (5, salvo configuração diferente). O portal já usou todos os envios do mês, então o documento não foi enviado à Clicksign. Um comentário no negócio avisa o cliente e informa quando o limite renova.

## Causa provável
- **Limite do mês atingido**: o portal não tem assinatura ativa do app e já enviou todos os documentos permitidos no mês.
- **Assinatura não reconhecida**: o cliente diz que pagou, mas a assinatura dele não está ativa para este portal.

## Como verificar
1. Na tela de Logs do app clicksign, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: clicksign.envelope.free_quota_exceeded` e veja os campos `used` (enviados no mês) e `limit` (limite do plano).
3. Na tela de Configurações do app, o contador mostra quantos documentos foram enviados no mês.
4. Se o cliente afirma ter assinatura, confira se ela está ativa para o domínio do portal.

## Como resolver
1. Sem assinatura: oriente o cliente a assinar o plano. Com a assinatura ativa, os envios voltam na hora, sem limite.
2. Se ele preferir não assinar, os envios voltam no dia 1º do mês seguinte.
3. Depois de liberado, o cliente precisa rodar o robô de novo no negócio: o documento bloqueado não é reenviado sozinho.

## Quando escalar
Se o cliente tem assinatura ativa para o portal e mesmo assim o envio foi bloqueado, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: clicksign.envelope.free_quota_exceeded`, domínio do parceiro, o horário do evento e o ID do negócio.
