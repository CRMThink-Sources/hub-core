## ADDED Requirements

### Requirement: Variáveis nomeadas no mapeamento e no widget
O diálogo "Variáveis padrão", a guarda do mapeamento e o preenchimento no widget SHALL funcionar também com variáveis nomeadas: cada variável do corpo, numerada ou nomeada, SHALL ser listada na ordem em que aparece, identificada por `{{n}}` ou `{{nome}}`, e o mapeamento SHALL ser guardado pela mesma identificação. A API SHALL recusar mapeamento que cite nome inexistente no corpo, como já faz com variável numérica inexistente. Mapeamentos de templates posicionais SHALL continuar valendo sem alteração.

#### Scenario: Diálogo lista variáveis nomeadas
- **WHEN** o operador abre "Variáveis padrão" de um template com corpo `Olá {{nome_cliente}}, pedido {{codigo_pedido}}`
- **THEN** o diálogo lista `{{nome_cliente}}` e `{{codigo_pedido}}`, nessa ordem, cada uma com seu seletor de campo

#### Scenario: Nome inexistente no corpo
- **WHEN** chega um pedido que liga `{{telefone}}` em um template cujo corpo só tem `{{nome_cliente}}`
- **THEN** o pedido é recusado e nada é guardado

#### Scenario: Widget preenche variável nomeada
- **WHEN** o operador escolhe, no Negócio, um template com `{{nome_cliente}}` ligada a "Contato › Nome" (Maria)
- **THEN** o widget mostra `{{nome_cliente}}` = "Maria"

#### Scenario: Mapeamento posicional preservado
- **WHEN** um template posicional já tinha `{{1}}` ligada a "Título"
- **THEN** o mapeamento continua válido e o diálogo o mostra como antes

### Requirement: Envio de template com variáveis nomeadas
O envio de um template nomeado SHALL entregar à Meta cada valor associado ao nome da sua variável, de modo que o texto recebido pelo contato seja o corpo com cada `{{nome}}` substituído pelo valor correspondente, independentemente da ordem em que os valores foram informados. O envio de templates posicionais SHALL permanecer como hoje. Todas as origens de envio (widget, robô, fila) SHALL seguir a mesma regra, e variável sem valor SHALL continuar bloqueando o envio.

#### Scenario: Envio pelo widget
- **WHEN** o operador envia o template `Olá {{nome_cliente}}, pedido {{codigo_pedido}}` com "Maria" e "A-123"
- **THEN** o contato recebe "Olá Maria, pedido A-123"

#### Scenario: Ordem dos valores não importa
- **WHEN** os valores chegam ao envio na ordem `codigo_pedido`, `nome_cliente`
- **THEN** cada valor é entregue à variável de mesmo nome e o texto recebido é o mesmo do cenário anterior

#### Scenario: Envio posicional inalterado
- **WHEN** o operador envia um template posicional com `{{1}}` e `{{2}}`
- **THEN** o envio ocorre exatamente como antes desta mudança

#### Scenario: Valor faltando
- **WHEN** falta o valor de uma variável nomeada
- **THEN** o envio é bloqueado como já ocorre com variável posicional
