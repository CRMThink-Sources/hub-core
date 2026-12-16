---
category: integration
audience: suporte
summary: A Meta segurou a mensagem: o número do cliente atingiu o limite de templates de marketing.
---
# genesys.whatsapp.marketing_limited

## O que significa
A mensagem saiu do CRMThink e o Genesys aceitou, mas a Meta (dona do WhatsApp) não entregou. Para proteger as pessoas de excesso de propaganda, a Meta limita quantos templates de marketing cada número recebe. Quando o número do cliente passa desse limite, ou interage pouco com essas mensagens, a Meta segura a entrega. A atividade no card aparece como "Não entregue", com o motivo em português.

O bloqueio é do número do cliente para a categoria marketing, não do template: trocar por outro template de marketing não resolve.

## Causa provável
- **Muitos templates de marketing recentes** para o mesmo número, vindos desta ou de outras empresas.
- **Pouca interação**: o cliente costuma não responder nem abrir esse tipo de mensagem.
- **Testes repetidos** para o mesmo celular durante a implantação.

## Como verificar
1. Na tela de Logs do app genesys, filtre pelo `traceKey` do ticket.
2. Confirme `código de erro: genesys.whatsapp.marketing_limited` e anote o telefone e o template da atividade no card.
3. Veja se outros envios para números diferentes no mesmo período foram entregues: se foram, o problema é só deste número.

## Como resolver
1. Peça para o cliente mandar uma mensagem ao número de WhatsApp da empresa; com a conversa aberta pelo cliente, envie de novo.
2. Se o assunto permitir, use um template da categoria utilidade, que não entra nesse limite. A categoria é definida na aprovação do template pela Meta.
3. Se houver outro telefone do cliente, tente por ele.
4. Evite disparos repetidos para o mesmo número em sequência.

## Quando escalar
Se todos os envios de marketing estiverem falhando com este código, para números diferentes, a conta do número remetente pode estar com qualidade baixa na Meta. Acione a equipe de desenvolvimento e o responsável pela conta no WhatsApp Manager. Anexe: `traceKey`, `código de erro: genesys.whatsapp.marketing_limited`, domínio do parceiro, templates usados e horários.
