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

**6. Entrega do clique para o navegador.** O evento chega no servidor, que valida o
`application_token`, confere atendente e linha e publica numa sala Socket.IO
autenticada por usuário. As salas atuais não têm autenticação e não são usadas.

**7. Linha externa por linha do ThinkZap.** `telephony.externalLine.add` na
ativação; `LINE_NUMBER` derivado do id do item da SPA identifica a linha no
evento. O usuário escolhe o número de saída nas configurações do próprio Bitrix.

**8. Configuração em `ufCrm93Settings`.** `callsEnabled` e `callAgentUserIds`, sem
migration. Alternativa: grupos de acesso do widget, que têm outra finalidade.

**9. Liberação na Z-API pelo cliente.** Ao ligar a opção, o servidor atualiza a
assinatura com `withCalls: true` usando o token de parceiro. A Z-API não permite
remover; desligar apenas bloqueia no app. Se o endpoint não for confirmado, a
ativação fica manual pelo suporte e a tela apenas verifica se a linha aceita
chamada.

## Risks / Trade-offs

- [Cartão não emitir eventos em chamada registrada pelo clique] → validar no grupo
  1 antes de construir; alternativa é `register` próprio.
- [Custo de `withCalls` recai sobre a HubThink sem cobrança no app] → confirmar
  com a Z-API antes de publicar em produção.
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

- Preço de `withCalls`.
- A Z-API grava no servidor ou pretende gravar?
- Webhook de mensagens avisa chamada perdida? Serviria a uma versão futura.
