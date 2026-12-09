## 1. Confirmação com a HubMessage/Z-API Omni (bloqueio)

- [ ] 1.1 (a documentação da Omni cobre `parameter_format` e `body_text_named_params`; falta a confirmação real numa WABA) Numa WABA de teste, criar um template `NAMED` com `parameter_format: 'NAMED'` e `body_text_named_params`, e registrar o corpo aceito/recusado
- [ ] 1.2 (evidência: a Meta recusou envio posicional de `{{nome}}` com `Parameter name is missing or empty`, código 100; falta confirmar o envio com `parameter_name` numa WABA) Enviar o template nomeado de duas formas (parâmetros posicionais e com `parameter_name`), com número controlado, e registrar qual funciona e se a ordem dos valores importa
- [ ] 1.3 Registrar o resultado no `design.md` (decisão 5) e atualizar o comentário de `template-message-sender.port.ts` com o que foi confirmado; se nenhuma forma funcionar, parar e decidir sobre a flag

## 2. API — domínio, validação e provider

- [x] 2.1 Criar o módulo de domínio com o regex de nome de variável nomeada e a função que extrai as variáveis do corpo (tipo, ordem de aparição, detecção de mistura), com testes
- [x] 2.2 Adicionar `parameterFormat` a `CreateTemplateInput` e ao domínio `Template` (padrão `POSITIONAL`), e expor na listagem/sincronização (`toDomainTemplate`)
- [x] 2.3 Estender `validateTemplateDefinition` (`template-definition.ts`): recusar mistura, nome inválido/repetido e exemplo faltando por formato, com mensagens em pt-BR; testes em `create-connector-template.test.ts` e `update-connector-template.test.ts`
- [x] 2.4 Tipar `body_text_named_params` em `hubmessage.types.ts` e fazer `hubmessage-template-provider.ts` enviar o `parameter_format` do input (criação) ou do template existente (edição); atualizar `hubmessage-template-provider.test.ts`
- [x] 2.5 Aceitar `parameterFormat` nos controllers de criar/editar template e recusar troca de formato na edição; testes dos controllers

## 3. API — mapeamento e envio

- [x] 3.1 Conferir que `set-template-variable-mapping` e `resolve-template-body` tratam chave nomeada (nome inexistente recusado, ordem por aparição) e cobrir com testes
- [x] 3.2 `parameter_name` confirmado (docs da Omni e incidente em produção): `TemplateMessageDescriptor` ganhou `bodyParameterNames?` (lista paralela a `bodyParameters`, em vez de `{ name?, value }[]`, para não mexer nos quatro pontos de entrada) e o adapter envia `parameter_name` só quando ela existe; a outbox guarda os nomes na coluna nova `template_parameter_names` (migration aditiva)
- [x] 3.3 Os nomes são derivados do corpo em `enqueue-template-send` (ponto único por onde passam widget, robô Bizproc e provedor SMS) e levados por `dispatch-widget-outbox-message` até o adapter; posicional segue idêntico (testes no enqueue, no despacho, no adapter e no repositório)
- [x] 3.4 Flag de liberação não necessária: a Omni documenta `parameter_format: NAMED` e `parameter_name`

## 4. Front — formulário de criação

- [x] 4.1 Trocar `VAR_REGEX`/`extractVariables` por extração de identificadores (`string[]`) e adaptar `examples`, `examplesFilled` e o preview para identificador
- [x] 4.2 Adicionar o seletor Posicional/Nomeada (padrão posicional; somente leitura na edição, lido de `parameter_format`) e o tipo `ConnectorTemplate` com o formato
- [x] 4.3 Evoluir `insertNextVariable` e o botão de variável: no formato nomeado, pedir o nome, validar `[a-z0-9_]+`, impedir duplicata levando o cursor à existente; testes em `template-view.test.ts`
- [x] 4.4 Montar o `example` por formato (`body_text` ou `body_text_named_params`) e bloquear mistura no corpo; testes
- [x] 4.5 Mensagens de i18n (`front/messages`) para o seletor, o campo de nome e os erros novos

## 5. Front — mapeamento e widget

- [x] 5.1 Adaptar `template-variables-mapping` e o diálogo "Variáveis padrão" para listar `{{chave}}` nomeada, mantendo o posicional como está; testes em `template-variables-mapping.test.ts`
- [x] 5.2 Adaptar `(widgets)/layouts/template-variables.ts` e o preenchimento do widget para chaves nomeadas e para o envio com nome; testes em `template-variables.test.ts`

## 6. Verificação e entrega

- [ ] 6.1 Rodar `yarn check-types`, `yarn lint` e `yarn test` em `api` e em `front` (feito: api e front verdes, exceto `bots/issue-text.test.ts` no front, que não é tocado por esta change; refazer ao fechar 3.2–3.4)
- [ ] 6.2 Validar em staging, com a WABA de teste: criar template nomeado, aprovar, mapear variáveis e enviar pelo widget e pelo robô; registrar o resultado
- [ ] 6.3 Criar a branch `task/template-variaveis-nomeadas` a partir da `develop`, commitar só os arquivos da change e, depois do deploy e da validação, arquivar a change (`/opsx:archive`)
