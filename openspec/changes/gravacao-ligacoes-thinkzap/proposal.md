# Proposal

## Why

As ligações do ThinkZap ficam registradas no CRM, mas sem o áudio. A Z-API já
grava a conversa e manda o link no aviso de encerramento (confirmado em
homologação em 28/12/2026, em chamada efetuada e recebida); falta levá-lo até a
ligação no Bitrix.

## What Changes

- Linhas com ligações ganham a chave **Gravar ligações**, desligada por padrão.
- Com a chave ligada, a gravação da conversa é anexada à ligação no Bitrix.
- Ativar as ligações passa a ligar, na Z-API, o "Notificar as enviadas por mim
  também" (sem ele as efetuadas não avisam). A opção é dividida com o
  "Espelhar mensagens do aparelho" e só desliga quando nenhum dos dois a usa.
- Os avisos de ligação da Z-API passam a ter tratamento próprio; hoje são
  descartados como repetidos. Eles também encerram o registro que ficou aberto.

Fora desta mudança: desligar a gravação na Z-API, transcrição, baixar ou guardar
o áudio em servidor nosso, gravar ligações anteriores, o cartão que abre como
conectado e o aviso `CALL_RECEIVED`, que segue como está.

## Capabilities

### New Capabilities

- `thinkzap/gravacao-ligacoes`: habilitar a gravação por linha, receber os avisos
  de ligação e anexar o áudio à chamada no Bitrix.

### Modified Capabilities

Nenhuma. `thinkzap/ligacoes-voz` ainda não está nas specs principais.

## Impact

- **API** (`modules/thinkzap`): configurações da linha, webhook da Z-API, fila de
  entrada, repositório de chamadas, telefonia do Bitrix, registro de falhas.
- **Front**: aba Ligações e traduções (pt/en/es).
- **Z-API**: `notifySentByMe` ligado em toda linha com ligações, o que aumenta o
  volume de webhooks.
- **Privacidade**: o link da gravação abre sem senha.
- Sem migration e sem variável de ambiente nova.
