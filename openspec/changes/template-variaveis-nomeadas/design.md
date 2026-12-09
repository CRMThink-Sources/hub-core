## Context

- O formulário (`template-form.tsx`) reconhece só `{{\d+}}` (`VAR_REGEX`, `extractVariables` devolve `number[]`) e o botão (`insertNextVariable`, em `template-view.ts`) insere sempre o próximo número. O `example` enviado à Meta é sempre `body_text: [[...]]`.
- O provider (`hubmessage-template-provider.ts`) fixa `parameter_format: 'POSITIONAL'`. O tipo `CreateTemplateParams` já aceita `'NAMED'` e `HubMessageTemplate` já lê `parameter_format?: string` na listagem.
- Os helpers de backend (`resolve-template-body`, `count-template-placeholders`, `resolve-robot-template-body`) já casam `[A-Za-z0-9_]+`, e o mapeamento de variáveis já é `Record<string, VariableFieldRef>` com `extractTemplateVariableKeys`. A tabela `core_thinkerszap_template_variable_mappings` não é afetada: a chave já é texto.
- O envio é posicional: `TemplateMessageDescriptor.bodyParameters: string[]` e o adapter (`hubmessage-template-sender.adapter.ts`) monta `parameters: [{ type: 'text', text }]`. O comentário em `template-message-sender.port.ts:26` afirma que isso também serve a template `NAMED`, o que **não está confirmado**: na API da Meta, template nomeado exige `parameter_name` em cada parâmetro do corpo.

## Goals / Non-Goals

**Goals:**
- Criar template com variáveis nomeadas, com validação e exemplos corretos.
- Mapear e preencher variáveis nomeadas no widget e enviar template nomeado corretamente.
- Não alterar nada para templates posicionais existentes.

**Non-Goals:**
- Converter template existente de um formato para o outro (a Meta não permite; é criar outro).
- Variável nomeada em URL de botão (a Meta só aceita `{{1}}` no fim da URL; `template-buttons.ts` fica como está).
- Variáveis nomeadas em cabeçalho de texto (o formulário hoje só cria cabeçalho de imagem).
- Migração de dados ou mudança de schema.

## Decisions

1. **Formato escolhido na criação e imutável.** Seletor "Posicional / Nomeada" no formulário, padrão posicional; na edição, só leitura, com o valor vindo de `parameter_format` do template. Alternativa descartada: inferir o formato pelo corpo, porque corpo sem variável não tem formato e a mistura passaria despercebida.
2. **Nome de variável `[a-z0-9_]+`.** É a regra da Meta para `NAMED` (minúsculas, dígitos e `_`). O botão passa a pedir o nome num campo curto antes de inserir; nome repetido leva o cursor à variável existente. O mesmo regex mora num módulo de domínio da API e é espelhado no front, como já se faz com o nome do template (`NAME_REGEX`).
3. **`extractVariables` devolve `string[]`** (identificadores, na ordem de primeira aparição; numéricos continuam ordenados). `examples` passa a ser indexado por identificador. O `example` sai como `body_text: [[...]]` (posicional) ou `body_text_named_params: [{ param_name, example }]` (nomeado), conforme a documentação de templates da Meta; o formato exato aceito pela Omni é confirmado junto com o teste de envio (tarefa 1).
4. **API.** `CreateTemplateInput` ganha `parameterFormat` (`'POSITIONAL' | 'NAMED'`, padrão posicional). `validateTemplateDefinition` recusa mistura, nome inválido e exemplo faltando por formato, com mensagem em pt-BR dizendo como corrigir (`InvalidTemplateError`). O provider repassa o formato em vez do literal `POSITIONAL`; na edição usa o formato do template existente. O domínio `Template` passa a carregar `parameterFormat` (padrão `POSITIONAL` quando a Meta não informa) e a listagem o expõe.
5. **Envio com `parameter_name` (confirmado).** A documentação da Omni (`openapi-template.json`) define `parameter_name` no parâmetro de texto do corpo ("Nome da variável, sem as chaves. Obrigatório em parâmetro `text` de `body` e `header` quando o template é `NAMED`"), e um cliente que criou `{{nome}}` recebeu da Meta `Parameter name is missing or empty` (HTTP 400, código 100) no envio posicional. Decisão: o nome de cada variável é derivado do corpo no enfileiramento (`namedTemplateVariableKeys`: há ao menos um nome que não é número; a Meta não deixa misturar formatos), gravado na coluna nova `template_parameter_names` da outbox e levado como `bodyParameterNames?` (lista paralela a `bodyParameters`) até o adapter, que acrescenta `parameter_name`. Alternativas descartadas: `bodyParameters: { name?, value }[]` (mexeria em widget, robô, SMS e fila) e reler o catálogo da Meta a cada envio (chamada remota por mensagem). Row anterior à coluna ou na fila antes do deploy segue sem nomes (como antes); reenvio de falha antiga de template nomeado continua recusado pela Meta e precisa ser refeito pelo operador.
6. **Mapeamento e widget.** Já são chaveados por texto; o trabalho é o front: `template-variables-mapping` e `template-variables.ts` do widget assumem número e precisam aceitar identificador, e a exibição troca `{{${n}}}` por `{{${chave}}}`. A ordenação é por aparição no corpo.
7. **Compatibilidade.** Sem campo `parameter_format` o template é posicional. Nenhum endpoint existente muda de forma incompatível; os campos novos são opcionais.

## Risks / Trade-offs

- **Envio nomeado**: coberto por testes e pela documentação da Omni, mas ainda sem confirmação numa WABA real (tarefas 1.1 e 1.2). Sem flag.
- **Contrato de envio atravessa vários caminhos** (widget, robô Bizproc, provedor SMS, fila `enqueue-template-send`) → mudança aditiva (`name` opcional) e teste por caminho, para não quebrar o posicional.
- **Formato dos exemplos aceito pela Omni** pode diferir do da Meta → validado no mesmo teste da tarefa 1, antes de fechar o formulário.
- **Template nomeado reprovado pela Meta** (ex.: nome de variável fora da regra) → a API valida antes de submeter, para o erro aparecer no formulário e não na revisão.
- **Staging e produção usam o mesmo portal Bitrix**: o teste de envio usa a WABA de teste com número controlado e nenhum envio a contato real.

## Migration Plan

Uma migration aditiva (`template_parameter_names JSON NULL` na outbox do ThinkZap), que pode subir antes da aplicação. Deploy normal: API primeiro (aceita o campo novo e continua aceitando o antigo), depois o front. Reversão: reverter o commit; templates nomeados já criados na Meta continuam existindo e a listagem os trata como posicionais, o que mostraria o corpo sem mapeamento correto. Por isso o formulário só é liberado após a tarefa 1.

## Open Questions

- Respondido pela documentação da Omni: `parameter_format` e `body_text_named_params` existem na criação; falta confirmar numa WABA real (tarefa 1.1).
- Respondido: `parameter_name` existe no envio e a Meta recusa envio posicional em template nomeado; falta confirmar o envio real (tarefa 1.2).
- Os textos do formulário nos três idiomas (`front/messages`) seguem o padrão existente; confirmar quais idiomas o formulário de template já cobre.
