# Design

## Context

Não há telefonia no código. A linha é um item da SPA 1146, com configurações em
`ufCrm93Settings`. Ver proposal.md.

Fatos confirmados na prova de conceito (`@z-api/call` 1.1.0):

- Sem ligações liberadas na instância, o servidor aceita o WebSocket e o fecha em
  menos de 100 ms, sem mensagem.
- O token de chamada vale para uma conexão.
- Os eventos chegam em dobro. `reject` encerra inclusive chamada atendida, e o
  `reason: 'rejected'` vem mesmo assim.
- O número recebido pode vir sem o nono dígito.
- O SDK escreve no console a URL com o token.

Da documentação do Bitrix: `ONEXTERNALCALLSTART` já entrega um `CALL_ID`
registrado; há um cartão de ligação nativo controlável por um único handler
`PAGE_BACKGROUND_WORKER` por app, que exige `errorHandlerUrl` e é removido se
demorar a carregar.

Confirmados em 23/12/2026 com um protótipo em `PAGE_BACKGROUND_WORKER` (app local,
SDK sem widget), chamadas reais em um portal e uma linha:

- Microfone e áudio funcionam nos dois sentidos, recebendo e efetuando.
- Os eventos do cartão chegam também na ligação iniciada pelo clique no CRM:
  `answer`, `skip`, `hangup` e `mute`.
- O cartão abre sozinho no clique, sem `telephony.externalCall.show`.
- O estado do cartão precisa ser definido em `initialized`, a partir de
  `CALL_DIRECTION` (`incoming` ou `outgoing`); sem isso a recebida abre como
  atendida. `initialized` chega antes de o servidor receber
  `ONEXTERNALCALLSTART`.
- O SDK avisa o encerramento duas vezes; a segunda não encontra mais o cartão.
  O motivo veio `rejected` ao desligar e `all_dismissed` ao recusar.
- O número recebido sem o nono dígito foi vinculado pelo Bitrix a um contato
  diferente do que tem o número com o nono dígito. O vínculo automático não
  basta: o servidor precisa buscar as duas formas e informar o contato no
  `register`.

Não testado: microfone negado, várias abas, mais de um atendente e outros
navegadores.

## Goals / Non-Goals

**Goals:**

- Usar o cartão do Bitrix como interface, sem telefone próprio na tela.
- Registro idempotente no servidor.

**Non-Goals:**

- Os itens "fora desta versão" da proposal.
- Corrigir a autenticação geral do ThinkZap (JWT sem expiração, identidade aceita
  do front no login). As rotas de chamada não dependem dela.

## Decisions

**1. SDK invisível dentro da página de fundo.** `autoWidget: false`; o cartão é
controlado pelos comandos `CallCard*` e pelos eventos `BackgroundCallCard::*`.
Alternativa: o widget flutuante do SDK, descartado porque a página de fundo não é
visível e o widget não conhece o CRM. A página é mínima, sem o layout do ThinkZap,
e carrega o SDK só depois de saber que o usuário atende alguma linha.

**2. Uma conexão por linha e por usuário.** `navigator.locks` elege uma aba líder.
Alternativa: deixar todas conectarem, que multiplica toques e tokens.

O clique pode cair no cartão de uma aba que não conectou, então os eventos do
cartão são repassados à líder por `BroadcastChannel`, e os comandos voltam para
todas. Não verificado no Bitrix.

**3. Autenticação própria nas rotas de chamada.** A página envia o access token do
BX24 e o servidor confirma o usuário com `user.current` antes de entregar o token
de chamada ou registrar. Não usar o JWT atual: ele não expira e o login aceita o
id informado pelo front. O corpo da resposta de `call-token` fica fora do log de
providers.

**4. O servidor fala com a telefonia do Bitrix.** O navegador só informa os
eventos. Recebida: `register` (uma vez), `show` para os demais atendentes, `hide`
quando um atende, `finish` no fim. Efetuada: reaproveita o `CALL_ID` do evento.
Alternativa: chamar do navegador, descartada por duplicar registro entre usuários.

**5. Tabela `ThinkzapCall`.** Chaves únicas por (instância, `callId` da Z-API) e
por `CALL_ID` do Bitrix; guarda linha, usuário, direção, número, horários de
`active` e `ended` e estado do registro. Dá idempotência, duração (o SDK não
informa) e a varredura das chamadas sem encerramento. `STATUS_CODE` vem de ter
havido `active` (200) ou não (304; 603 quando o atendente recusa), nunca do
`reason`.

**6. Entrega do clique para o navegador.** O evento chega no servidor, que
confirma com `user.current` que o access token do evento é de quem o evento diz
que clicou, confere atendente e linha, abre a chamada e publica num namespace
Socket.IO autenticado, numa sala por usuário. O namespace padrão não serve: nele
qualquer conexão entra na sala que pedir. Alternativa: validar o
`application_token`, descartada porque o ThinkZap não o guarda e os portais já
instalados não teriam como fornecê-lo.

**7. Linha externa por linha do ThinkZap.** `telephony.externalLine.add` na
ativação; `LINE_NUMBER` derivado do id do item da SPA identifica a linha no
evento. O usuário escolhe o número de saída nas configurações do próprio Bitrix.

A tela é uma aba própria, **Ligações**, com atendentes e um "Como usar";
escolhida em 23/12/2026 entre três mockups. Só aparece em linha Z-API e com o
ambiente habilitado.

Ao desativar, a linha externa é removida (`telephony.externalLine.delete`); se
o Bitrix falhar, a desativação vale do mesmo jeito. No instalador, o registro
das ligações é o único passo tolerante a falha: portal sem a permissão de
telefonia não pode perder o app. As URLs vêm de `THINKZAP_CALLS_PAGE_URL` e
`THINKZAP_CALLS_API_URL`.

**8. Configuração em `ufCrm93Settings`.** `callsEnabled` e `callAgentUserIds`, sem
migration. Alternativa: grupos de acesso do widget, que têm outra finalidade.

**9. O app não libera ligações na Z-API.** Em 22/12/2026 a liberação feita em uma
instância valeu para todas as instâncias. O servidor não altera a assinatura nem
usa o token de parceiro para isso: ligar a opção só registra a linha no Bitrix.
Alternativa descartada: atualizar a assinatura com `withCalls: true` linha a
linha.

## Risks / Trade-offs

- [Custo de `withCalls`, possivelmente já valendo para todas as instâncias,
  recai sobre a HubThink sem cobrança no app] → confirmar com a Z-API antes de
  publicar em produção.
- [Instância criada depois de 22/12 pode não nascer liberada] → validar na
  tarefa 1.1.
- [Chamada sem ninguém conectado se perde] → documentado como fora de escopo.
- [Token no console] → token de uso único; pedir correção à Z-API.
- [Dependência sem documentação] → fixar a versão exata do SDK.
- [Página de fundo lenta é desregistrada pelo Bitrix] → resposta estática e
  carga tardia; `errorHandlerUrl` registra o alerta.
- [Staging e produção no mesmo portal] → flag `THINKZAP_CALLS_ENABLED`.

## Migration Plan

1. Publicar `telephony` no manifesto do app de homologação e reautorizar.
2. Deploy com a migration e a flag ligada só em staging.
3. Registrar placement e evento nos portais instalados por ação no backoffice.
4. Repetir em produção após validação.

Rollback: desligar a flag e desfazer o placement e o evento. A tabela permanece.

## Open Questions

- Preço de `withCalls` e se é cobrado por instância.
- A Z-API grava no servidor ou pretende gravar?
- Webhook de mensagens avisa chamada perdida? Serviria a uma versão futura.
