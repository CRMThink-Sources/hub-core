# Spec Delta

## Purpose

Define a aba "Campanhas" do ThinkZap: onde o administrador acompanha, dentro da aplicação, as campanhas de marketing disparadas pelo Bitrix, com o andamento (enviado, entregue, lido, falhou), o motivo das falhas e a lista de destinatários, por campanha.

## ADDED Requirements

### Requirement: A aba Campanhas existe no menu e é exclusiva do administrador
O ThinkZap SHALL ter um item "Campanhas" no menu, que abre `/thinkzap/campanhas`, visível **somente** ao administrador do ThinkZap. A API da aba SHALL recusar qualquer usuário que não seja administrador, mesmo com acesso ao app, e SHALL devolver dados só da instalação do token. A página SHALL funcionar em português, inglês e espanhol, no idioma que o usuário já escolheu no app.

#### Scenario: Administrador abre a aba
- **WHEN** o administrador do ThinkZap abre o app
- **THEN** o menu mostra "Campanhas" e a página abre com a lista de campanhas do período

#### Scenario: Operador sem papel de administrador
- **WHEN** um usuário com acesso ao ThinkZap, mas sem papel de administrador, abre o app ou chama a API de campanhas
- **THEN** o menu não mostra "Campanhas" e a API responde recusa de permissão, sem devolver nenhum dado

#### Scenario: Dado de outra instalação
- **WHEN** o administrador de uma instalação consulta o detalhe de uma campanha de outra instalação
- **THEN** a API responde "não encontrado"

### Requirement: Os destinatários de uma campanha são agrupados em lotes
O ThinkZap SHALL agrupar os destinatários recebidos pelo provedor de SMS do Bitrix em **lotes**, porque o Bitrix não informa a campanha no disparo. Um lote SHALL reunir os destinatários da mesma instalação e do mesmo provedor (a mesma linha e, no oficial, o mesmo template) cujo intervalo entre dois disparos consecutivos não passe da janela de agrupamento (padrão de 30 minutos, configurável). Passada a janela sem novo disparo, o próximo destinatário SHALL abrir um lote novo. O lote SHALL ser identificado já no recebimento do disparo, e um destinatário reenviado pelo Bitrix com o mesmo identificador de mensagem SHALL NOT entrar duas vezes. A tela SHALL apresentar o lote como "Campanha" com data e hora de início e a linha e o template usados, e SHALL avisar que o agrupamento é feito pelo ThinkZap.

#### Scenario: Rajada de um mesmo provedor
- **WHEN** o Bitrix dispara 500 destinatários do mesmo provedor em poucos minutos
- **THEN** a lista mostra uma única campanha com 500 destinatários

#### Scenario: Duas campanhas separadas por mais que a janela
- **WHEN** o mesmo provedor dispara hoje de manhã e de novo à tarde, com intervalo maior que a janela
- **THEN** a lista mostra duas campanhas distintas

#### Scenario: Provedores diferentes ao mesmo tempo
- **WHEN** duas campanhas com templates diferentes disparam ao mesmo tempo
- **THEN** a lista mostra uma campanha para cada template, sem misturar destinatários

#### Scenario: Reenvio do mesmo destinatário pelo Bitrix
- **WHEN** o Bitrix repete o disparo com o mesmo identificador de mensagem
- **THEN** o destinatário continua contado uma única vez e nenhuma mensagem sai em duplicidade

### Requirement: Entrega, leitura e recusa da campanha são registradas
O ThinkZap SHALL registrar para cada destinatário de campanha os mesmos fatos que registra para os demais envios: horário de Entregue, de Lido e a recusa informada depois do aceite, com o código e o motivo. Esse registro SHALL NOT criar comentário na timeline do CRM nem notificação no Bitrix, e SHALL NOT alterar o status que a campanha já reporta à tela de campanha do Bitrix (na fila, entregue, não entregue ou falhou).

#### Scenario: Provedor confirma entrega e leitura
- **WHEN** o provedor oficial informa que a mensagem de um destinatário da campanha foi entregue e depois lida
- **THEN** o destinatário passa a Entregue e depois a Lido, e nenhum aviso é criado no CRM

#### Scenario: Meta recusa depois do aceite
- **WHEN** a Meta recusa a mensagem de um destinatário depois de o envio ter sido aceito
- **THEN** o destinatário passa a Falhou com o código e o motivo, e a campanha conta uma falha a mais

#### Scenario: Linha Z-API
- **WHEN** a campanha sai por uma linha Z-API, que não informa entrega por mensagem
- **THEN** os destinatários aparecem como Enviado e a tela avisa que esse provedor não confirma entrega

### Requirement: A lista mostra as campanhas com o andamento
A lista SHALL mostrar, da mais recente para a mais antiga e com paginação no servidor, uma linha por campanha com: início e fim do disparo, linha, template (quando houver), total de destinatários e os totais Aguardando, Enviados, Entregues, Lidos e Falhos. Enviados SHALL contar o que o provedor aceitou; Entregues SHALL incluir os Lidos. O período SHALL ter padrão de 30 dias e máximo igual à retenção, e um período maior SHALL ser limitado em vez de recusado. A lista SHALL ter filtro por linha.

#### Scenario: Campanha em andamento
- **WHEN** uma campanha tem destinatários ainda na fila
- **THEN** a linha mostra o total e quantos estão Aguardando, e os totais mudam a cada nova consulta

#### Scenario: Totais coerentes
- **WHEN** uma campanha tem 100 destinatários, 90 aceitos pelo provedor, 60 entregues, 30 lidos e 10 falhos
- **THEN** a linha mostra Enviados 90, Entregues 60 (incluindo os lidos), Lidos 30 e Falhos 10

#### Scenario: Período acima da retenção
- **WHEN** o administrador pede um período maior que a retenção
- **THEN** a lista usa a retenção como limite e informa o limite aplicado

### Requirement: O detalhe da campanha mostra os motivos de falha e os destinatários
O detalhe SHALL mostrar os totais da campanha, o ranking dos motivos de falha (motivo traduzido no idioma da instalação, código da Meta e quantidade, do mais frequente ao menos frequente) e a lista paginada dos destinatários com telefone, horário e status, filtrável por status e por trecho do telefone. O motivo de cada falha SHALL usar as mesmas frases do comentário do CRM dos demais envios.

#### Scenario: Muitos destinatários recusados pela Meta
- **WHEN** 40 destinatários da campanha foram recusados por preservação de engajamento do contato
- **THEN** o ranking mostra esse motivo, traduzido, com o código e a contagem 40

#### Scenario: Filtrar os que falharam
- **WHEN** o administrador filtra os destinatários por Falhou
- **THEN** a lista mostra só os falhos, cada um com o seu motivo, com paginação

### Requirement: O histórico de campanhas é guardado pelo mesmo prazo dos envios
O histórico dos destinatários de campanha SHALL ser guardado pelo mesmo prazo dos demais envios rastreados (90 dias por padrão) e SHALL NOT ser apagado pelo expurgo de 7 dias das falhas. Destinatário ainda na fila ou em envio SHALL NOT ser apagado. Depois do prazo, o destinatário e a campanha que ficar sem destinatários SHALL deixar de aparecer. A tela SHALL informar o prazo.

#### Scenario: Falha de campanha com 30 dias
- **WHEN** um destinatário de campanha falhou há 30 dias
- **THEN** ele continua consultável no detalhe da campanha

#### Scenario: Campanha além do prazo
- **WHEN** todos os destinatários de uma campanha passaram do prazo de retenção
- **THEN** a campanha não aparece mais na lista

#### Scenario: Campanha anterior a esta funcionalidade
- **WHEN** existem disparos de campanha gravados antes de o lote ser identificado
- **THEN** eles não aparecem na aba, e a tela não promete histórico anterior à data de ativação

### Requirement: A aba não expõe dado pessoal além do necessário
A lista de destinatários SHALL mostrar telefone e o texto renderizado apenas ao administrador da instalação. Nenhum telefone nem texto de mensagem SHALL ir para log; o log SHALL registrar só contagens e filtros.

#### Scenario: Consulta com muitos destinatários
- **WHEN** o administrador abre o detalhe de uma campanha grande
- **THEN** o log do servidor traz apenas contagem, filtros e identificadores, sem telefone nem texto
