## ADDED Requirements

### Requirement: Formato das variáveis do template
O formulário de criação de template SHALL permitir escolher o formato das variáveis do corpo: posicional (`{{1}}`, `{{2}}`), que é o padrão, ou nomeado (`{{nome_cliente}}`). O formato SHALL ser definido na criação e SHALL NOT poder ser alterado na edição, e o formulário SHALL NOT aceitar no mesmo corpo variáveis dos dois formatos. A API SHALL cadastrar o template na Meta com o formato escolhido, e templates sem formato declarado (criados antes ou fora do ThinkZap) SHALL ser tratados como posicionais.

#### Scenario: Padrão continua posicional
- **WHEN** o operador abre o formulário de criação e adiciona uma variável sem mexer no formato
- **THEN** o corpo recebe `{{1}}` e o template é cadastrado como posicional

#### Scenario: Escolher formato nomeado
- **WHEN** o operador escolhe o formato nomeado e adiciona uma variável com o nome `nome_cliente`
- **THEN** o corpo recebe `{{nome_cliente}}` no cursor e o template é cadastrado como nomeado

#### Scenario: Formato bloqueado na edição
- **WHEN** o operador edita um template nomeado
- **THEN** o formulário mostra o formato nomeado sem permitir trocá-lo

#### Scenario: Mistura de formatos recusada
- **WHEN** o corpo de um template nomeado contém `{{1}}` junto com `{{nome_cliente}}`
- **THEN** o formulário informa o problema e não permite salvar, e a API recusa o pedido se ele chegar assim

### Requirement: Nome de variável nomeada
No formato nomeado, o nome de cada variável SHALL conter só letras minúsculas, dígitos e `_`, e SHALL ser único no corpo (a mesma variável pode aparecer mais de uma vez no texto). O formulário SHALL recusar nome vazio, com maiúscula, espaço, acento ou outro símbolo, informando o que corrigir, e a API SHALL aplicar a mesma regra.

#### Scenario: Nome válido
- **WHEN** o operador informa o nome `codigo_pedido`
- **THEN** a variável `{{codigo_pedido}}` é inserida no corpo

#### Scenario: Nome inválido
- **WHEN** o operador informa `Nome Cliente`
- **THEN** o formulário não insere a variável e explica que só são aceitos minúsculas, dígitos e `_`

#### Scenario: Nome repetido
- **WHEN** o operador tenta adicionar `nome_cliente` e o corpo já tem `{{nome_cliente}}`
- **THEN** o formulário não duplica a variável e leva o cursor para a já existente

### Requirement: Exemplos por formato de variável
O formulário SHALL exigir um exemplo para cada variável do corpo, identificado pelo número (posicional) ou pelo nome (nomeado), e SHALL enviar à Meta o exemplo no formato do template: lista de valores em ordem para o posicional e pares nome/valor para o nomeado. Sem todos os exemplos preenchidos o formulário SHALL NOT permitir salvar.

#### Scenario: Exemplos de template nomeado
- **WHEN** o corpo tem `Olá {{nome_cliente}}, pedido {{codigo_pedido}}` e o operador preenche "Maria" e "A-123"
- **THEN** o cadastro leva os exemplos associados a `nome_cliente` e `codigo_pedido`

#### Scenario: Exemplo faltando
- **WHEN** falta o exemplo de uma das variáveis
- **THEN** o formulário bloqueia o salvamento e indica a variável sem exemplo

### Requirement: Listagem informa o formato das variáveis
A listagem de templates da linha, inclusive os trazidos pela sincronização, SHALL informar o formato das variáveis de cada template, assumindo posicional quando a Meta não o informa.

#### Scenario: Template sincronizado sem formato
- **WHEN** a sincronização traz um template sem formato declarado e com `{{1}}` no corpo
- **THEN** a listagem o apresenta como posicional
