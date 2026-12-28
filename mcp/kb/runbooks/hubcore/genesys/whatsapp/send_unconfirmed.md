---
category: integration
audience: suporte
summary: O Genesys não respondeu a tempo ao envio do WhatsApp, então não dá para saber se a mensagem saiu.
---
# genesys.whatsapp.send_unconfirmed

## O que significa
O app pediu o envio do template ao Genesys, mas a resposta não chegou: o tempo de resposta se esgotou, a conexão caiu ou o Genesys respondeu com erro interno. Nesses casos a mensagem pode ter saído ou não. Para não mandar a mesma mensagem duas vezes ao cliente, o app não reenvia sozinho.

## Causa provável
- **Genesys lento ou instável** no momento do envio.
- **Queda de rede** entre o CRMThink e o Genesys.

## Como verificar
1. Confira no Genesys se existe uma conversa de WhatsApp recente com esse número.
2. Se possível, confirme com o cliente se a mensagem chegou.

## Como resolver
1. Se a mensagem chegou, não faça nada.
2. Se não chegou, envie de novo pela aba "Genesys - WhatsApp".

## Quando escalar
Se o erro se repete em vários envios seguidos, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.whatsapp.send_unconfirmed` e domínio do parceiro.
