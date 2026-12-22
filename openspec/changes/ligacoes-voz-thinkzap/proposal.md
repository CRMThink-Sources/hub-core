# Proposal

## Why

Quem atende pelo ThinkZap hoje só troca mensagens: para ligar ao cliente, sai do
Bitrix e usa o celular, e a conversa não fica registrada no CRM. A Z-API passou a
oferecer ligações de WhatsApp pelo navegador, e uma prova de conceito manual
confirmou que ligar e atender funcionam, inclusive com o microfone liberado no
iframe do app.

## What Changes

- Linhas Z-API ganham a opção **Ligações**, ligada pelo próprio cliente nas
  configurações da linha, junto com a lista de usuários que atendem.
- Clicar no telefone no CRM liga pelo WhatsApp da linha, usando o cartão de
  ligação nativo do Bitrix (desligar, microfone, cronômetro).
- Chamada recebida toca no Bitrix para os usuários definidos na linha; o primeiro
  que atende fica com ela.
- Cada ligação vira registro de telefonia e atividade no CRM, com direção,
  duração e resultado.
- O app passa a exigir a permissão `telephony`: portais já instalados precisam
  reautorizar.
- Recurso atrás de flag de ambiente, desligada por padrão.

Fora desta versão: gravação, transcrição, vídeo, transferência, espera, linhas
HubMessage, aplicativo móvel do Bitrix, cobrança e registro de chamada perdida
quando nenhum atendente está com o Bitrix aberto.

## Capabilities

### New Capabilities

- `thinkzap/ligacoes-voz`: habilitar ligações por linha, ligar pelo CRM, receber
  e atender no Bitrix e registrar a chamada na telefonia do CRM.

### Modified Capabilities

Nenhuma. A opção nova nas configurações da linha é coberta pela capability nova,
sem mudar o comportamento descrito em `thinkzap/configuracao-linha`.

## Impact

- **API** (`modules/thinkzap`): configurações da linha, cliente Z-API (token de
  chamada e liberação de ligações na assinatura), tabela nova de chamadas
  (migration), handler do evento `ONEXTERNALCALLSTART`, instalador, envs.
- **Front**: página de fundo (`PAGE_BACKGROUND_WORKER`), aba de ajustes da linha,
  traduções, dependência `@z-api/call`.
- **Bitrix**: permissão `telephony`, placement, evento e linhas externas.
- **Z-API**: a liberação de ligações não pode ser desfeita sem cancelar a
  assinatura, e o custo dela não está documentado.
