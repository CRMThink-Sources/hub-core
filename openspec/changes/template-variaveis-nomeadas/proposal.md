# Proposal

## Why

Ao criar um template do WhatsApp Oficial, toda variável entra como número (`{{1}}`, `{{2}}`…). Num corpo com várias variáveis, o operador não sabe o que é `{{3}}` sem reler o texto, reordenar o texto obriga a renumerar tudo e o diálogo "Variáveis padrão" mostra só números. A Meta aceita variáveis nomeadas (`{{nome_cliente}}`) num formato de parâmetro próprio (`NAMED`), e hoje o ThinkZap só cria templates `POSITIONAL`.

## What Changes

- Formulário de criação de template ganha a escolha do formato das variáveis: **Posicional** (`{{1}}`, padrão, como hoje) ou **Nomeada** (`{{nome_cliente}}`). O formato é definido na criação e não muda na edição (a Meta não permite misturar os dois no mesmo template).
- No formato nomeado, o botão "adicionar variável" pede o nome, validado como `[a-z0-9_]+` em minúsculas, único no corpo, e insere `{{nome}}` no cursor.
- A extração de variáveis do corpo passa a devolver identificadores (texto), não só números; os exemplos exigidos pela Meta passam a ser montados no formato certo de cada tipo (`body_text` para posicional, `body_text_named_params` para nomeada).
- A API envia `parameter_format` conforme o template (hoje fixo em `POSITIONAL`), valida nomes e exemplos por formato e recusa mistura.
- A listagem/sincronização passa a expor o `parameter_format` de cada template, para o front saber o que exibir e mapear. Template existente sem o campo é tratado como `POSITIONAL`.
- O mapeamento "Variáveis padrão" e o preenchimento do widget passam a aceitar variável nomeada (a chave do mapeamento deixa de ser só numérica).
- **Envio**: a Meta exige `parameter_name` em cada parâmetro de template nomeado. O contrato interno hoje é posicional (`bodyParameters: string[]`). A change inclui a confirmação, numa WABA de teste, de como a HubMessage/Z-API Omni trata o envio, e o ajuste do contrato de envio (`{ name, value }`) se a confirmação mostrar que é necessário.
- Templates já existentes continuam `POSITIONAL`, sem migração.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `thinkzap/gestao-templates-oficial`: o formulário de criação passa a oferecer variáveis nomeadas (escolha de formato, nome validado, exemplos por formato) e a API valida e envia o formato declarado.
- `thinkzap/variaveis-template-oficial`: o mapeamento de variáveis e o preenchimento no widget passam a funcionar com variáveis nomeadas, e o envio do template nomeado leva o nome de cada parâmetro.

## Impact

- `front`: `template-form.tsx` (`VAR_REGEX`, `extractVariables`, montagem do `example`), `template-view.ts` (`insertNextVariable`), tipos de `ConnectorTemplate`, diálogo de variáveis padrão (`template-variables-mapping`), `use-connector-templates.ts`, `(widgets)/layouts/template-variables.ts`, mensagens i18n (pt/en/es conforme `front/messages`).
- `api`: `hubmessage-template-provider.ts` (`parameter_format`), `hubmessage.types.ts` (exemplo `body_text_named_params`), `template-definition.ts` (validação), `resolve-template-body.ts`/`count-template-placeholders.ts` (já aceitam `[A-Za-z0-9_]+`), caso de uso e controller de mapeamento (`set-template-variable-mapping`), e, se a validação exigir, `template-message-sender.port.ts`, `hubmessage-template-sender.adapter.ts` e quem monta `bodyParameters` (widget, robô Bizproc, provedor SMS, fila).
- Schema Prisma: uma coluna nova e aditiva na outbox (`template_parameter_names`, nullable) para o envio levar o nome de cada variável. O mapeamento já guardava a chave como texto e não muda.
- Dependência externa: comportamento da HubMessage/Z-API Omni para `NAMED`, a validar em WABA de teste antes de liberar.
