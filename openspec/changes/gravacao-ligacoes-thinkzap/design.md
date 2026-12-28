# Design

## Context

Observado em homologação (28/12/2026):

- `CALL_ENDED` de chamada atendida traz `callDuration` e `callRecordingUrl`
  (`.mp3`, público). Recusada pelo cliente: `CALL_ENDED` sem os dois. Perdida:
  `CALL_MISSED`.
- O aviso da efetuada vem com `fromMe=true` e só chega com `notifySentByMe`.
- Os avisos de uma mesma recebida repetem o `messageId`, e o `jobId` atual
  descarta todos menos o primeiro.

A chamada já é guardada em `ThinkzapCall`, com chave única por instância e
`callId` da Z-API. A captura de falhas de entrada grava o corpo do job.

Não verificado: se o Bitrix aceita o link em `RECORD_URL` (a resposta é
`application/octet-stream`); se o `callId` do aviso é o mesmo do SDK nas
efetuadas; por quanto tempo o link vale.

## Goals / Non-Goals

**Goals:** anexar sem depender do navegador aberto e sem guardar áudio.

**Non-Goals:** ver proposal.md.

## Decisions

**1. Desvio no handler, antes de `fromMe`.** `CALL_ACCEPTED`, `CALL_STARTED`,
`CALL_ENDED` e `CALL_MISSED` (não `CALL_MISSED_VOICE`/`VIDEO`, das linhas sem
ligações, que seguem como estão) viram job `call-event` com `jobId` `zapi-call-<callId>-<notification>`. Só
`CALL_ENDED` e `CALL_MISSED` produzem efeito. Alternativa: mudar o `jobId` das
mensagens, descartada porque os avisos entrariam no canal aberto como mensagem.

**2. Fila `thinkzap-inbound` já existente.** Sem worker novo no deploy. O job de
ligação leva mais tentativas e espera crescente (cerca de 1 h no total), porque o
link pode vencer e o Bitrix pode estar indisponível.

**3. Atraso de 30 s antes de processar.** Dá ao navegador a chance de encerrar o
registro com o resultado certo (ex.: recusada, 603). Se continuar aberto, o
servidor o reivindica com `claimFinish` e encerra: 200 com `callDuration` quando
há gravação; 304 no `CALL_MISSED`. `CALL_ENDED` sem gravação não encerra nada.
Se o registro ainda não tiver `bitrixCallId`, o job é repetido.

**4. `telephony.externalCall.attachRecord` com `RECORD_URL`.** O Bitrix baixa o
arquivo; chamar de novo substitui a gravação, então repetir é seguro.
Alternativa (se a validação 1.1 falhar): baixar em memória e enviar
`FILE_CONTENT`.

**5. Chave `callRecordingEnabled` em `ufCrm93Settings`,** sem migration,
conferida no processamento junto com `callsEnabled`.

**6. `notifySentByMe` = espelhamento OU ligações.** Calculado sobre o resultado
do merge, estrito como hoje (falhou na Z-API, nada é gravado). É chamado quando o
valor muda e também quando o patch liga as ligações ou a gravação, para corrigir linha ativada
antes desta mudança. O worker de espelhamento já descarta pela chave própria,
antes de contar na cadência.

**7. Link fora de logs e históricos.** A captura de falha remove
`callRecordingUrl` do corpo; erros do Bitrix são registrados só pela mensagem.

## Risks / Trade-offs

- [Link público e no job do Redis por até 7 dias se falhar] → remover do job ao
  concluir e não exibir.
- [Z-API grava mesmo com a chave desligada] → informar o cliente; perguntar à
  Z-API se há como desligar e por quanto tempo guarda.
- [Mais webhooks em linhas com ligações] → o descarte já existe no worker.
- [Instância recriada volta sem `notifySentByMe`] → limitação já presente no
  espelhamento; salvar a linha de novo corrige.

## Migration Plan

1. Deploy com a flag de ligações ligada só em staging.
2. Nas linhas de teste que já usam ligações, desligar e ligar de novo.
3. Validar e repetir em produção junto com as ligações.

Rollback: desligar a chave da linha.

## Open Questions

- Preço e retenção da gravação na Z-API.
