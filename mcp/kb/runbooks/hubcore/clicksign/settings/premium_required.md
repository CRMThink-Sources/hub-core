---
category: validation
audience: suporte
summary: Os recursos da aba Extra (selfie, biometria facial, assinatura manuscrita, documento oficial e rubrica) são do plano Premium, e este portal não tem assinatura ativa.
---
# clicksign.settings.premium_required

## O que significa
O app Clicksign tem uma parte gratuita e uma parte Premium. Tudo o que fica na aba Extra das Configurações (selfie, biometria facial, assinatura manuscrita, documento oficial e rubrica) é Premium. Este erro aparece quando alguém tenta salvar as Configurações com um desses recursos ligado, mas o portal (o Bitrix24 do cliente final) não tem assinatura Premium ativa. O CRMThink recusa o salvamento para não gravar um recurso que o portal não contratou.

## Causa provável
- **Portal sem assinatura** (mais comum): o cliente usa o plano gratuito e tentou ligar um recurso da aba Extra.
- **Assinatura encerrada**: a assinatura existia, mas foi cancelada ou terminou, então o portal voltou ao plano gratuito.
- **Pagamento ainda sendo confirmado**: o cliente acabou de assinar e salvou as Configurações antes de a confirmação do pagamento chegar.

## Como verificar
1. Na tela de Logs do app clicksign, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: clicksign.settings.premium_required`.
3. Peça ao parceiro para abrir a tela Pagamentos do app no portal do cliente e dizer o que aparece em "Plano atual" (Gratuito, ou o nome do plano com o status).

## Como resolver
1. Se o plano atual for Gratuito: explique que os recursos da aba Extra são do plano Premium. O cliente pode assinar pela tela Pagamentos do próprio app, ou desmarcar esses recursos e salvar de novo, e o restante funciona normalmente.
2. Se o cliente acabou de assinar: peça para aguardar alguns minutos, recarregar a tela Pagamentos até o plano aparecer como Ativa, e então salvar as Configurações de novo.
3. Se o plano aparecer como Cancelada: oriente o cliente a assinar de novo pela tela Pagamentos.

## Quando escalar
Se a tela Pagamentos mostra o plano Premium como Ativa e o erro continua ao salvar, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: clicksign.settings.premium_required`, domínio do parceiro, horário do evento e um print da tela Pagamentos.
