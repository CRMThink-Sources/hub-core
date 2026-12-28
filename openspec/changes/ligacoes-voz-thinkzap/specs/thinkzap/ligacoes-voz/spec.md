# Spec Delta

## Purpose

Permite que atendentes façam e recebam ligações de voz do WhatsApp de uma linha
Z-API dentro do Bitrix24, com cada chamada registrada na telefonia e no CRM.

## ADDED Requirements

### Requirement: Ligações são habilitadas por linha
O sistema SHALL permitir que quem administra conexões ligue ou desligue as
ligações de uma linha Z-API e escolha os usuários que atendem. As ligações SHALL
vir desligadas por padrão e MUST NOT ser oferecidas em linhas HubMessage.

#### Scenario: Primeira ativação
- **WHEN** o administrador liga as ligações de uma linha
- **THEN** a linha passa a aparecer no Bitrix como número de saída disponível

#### Scenario: Registro da linha falha
- **WHEN** o Bitrix não aceita o registro da linha como número de saída
- **THEN** a opção continua desligada e o administrador vê o motivo

#### Scenario: Ativação sem atendentes
- **WHEN** o administrador tenta ligar as ligações sem escolher nenhum usuário
- **THEN** o sistema recusa e pede ao menos um atendente

#### Scenario: Desativação
- **WHEN** o administrador desliga as ligações da linha
- **THEN** ninguém consegue ligar nem atender por ela, e ela deixa de aparecer no
  Bitrix como número de saída

### Requirement: Só atendentes da linha usam o telefone dela
O sistema SHALL entregar credencial de chamada somente a usuário do Bitrix com
identidade confirmada junto ao Bitrix, que seja atendente de uma linha ativa, com
ligações ligadas e sem bloqueio de assinatura. A credencial permanente da linha
MUST NOT chegar ao navegador nem a logs.

#### Scenario: Usuário fora da lista
- **WHEN** um usuário que não é atendente pede credencial de chamada da linha
- **THEN** o pedido é recusado

#### Scenario: Identidade declarada pelo navegador
- **WHEN** o pedido informa um usuário que o Bitrix não confirma
- **THEN** o pedido é recusado

#### Scenario: Página sem linha atendida
- **WHEN** um usuário que não atende nenhuma linha navega pelo Bitrix
- **THEN** nada aparece, nenhum microfone é pedido e nenhuma conexão é aberta

### Requirement: Ligar pelo CRM
O sistema SHALL ligar, pela linha escolhida no Bitrix, para o número clicado pelo
atendente, mostrando o andamento no cartão de ligação.

#### Scenario: Ligação atendida
- **WHEN** o atendente clica no telefone e o cliente atende
- **THEN** há áudio nos dois sentidos e o cartão mostra a conversa com cronômetro

#### Scenario: Número sem WhatsApp
- **WHEN** o número clicado não tem WhatsApp
- **THEN** o cartão informa o motivo e a chamada é encerrada como não completada

#### Scenario: Usuário sem permissão na linha
- **WHEN** o clique vem de quem não é atendente da linha
- **THEN** a chamada não é feita e o usuário é informado

#### Scenario: Celular sem o nono dígito
- **WHEN** o número do CRM difere do cadastrado no WhatsApp apenas pelo nono
  dígito
- **THEN** a ligação é feita para o número que existe no WhatsApp

### Requirement: Receber e atender
O sistema SHALL mostrar a chamada recebida aos atendentes da linha que estiverem
com o Bitrix aberto. O primeiro que atender SHALL ficar com a chamada.

#### Scenario: Um atende
- **WHEN** um dos atendentes clica em atender
- **THEN** ele conversa com o cliente e o cartão some para os demais

#### Scenario: Várias abas abertas
- **WHEN** o atendente tem várias abas do Bitrix abertas
- **THEN** a chamada toca uma única vez para ele

#### Scenario: Microfone negado
- **WHEN** o navegador não tem permissão de microfone
- **THEN** o atendente é orientado a liberar e a chamada não é atendida muda

### Requirement: Toda chamada atendida por um atendente conectado é registrada
O sistema SHALL registrar cada chamada uma única vez na telefonia do Bitrix, com
direção, linha, número, usuário, duração e resultado, vinculada ao contato do CRM
quando existir. A busca do contato SHALL considerar o número com e sem o nono
dígito.

#### Scenario: Eventos repetidos
- **WHEN** a operadora ou várias abas informam o mesmo evento mais de uma vez
- **THEN** existe um só registro e uma só atividade no CRM

#### Scenario: Conversa encerrada
- **WHEN** uma chamada atendida termina, por qualquer lado
- **THEN** ela é registrada como atendida, com a duração da conversa

#### Scenario: Não atendida
- **WHEN** a chamada termina sem ter sido atendida
- **THEN** ela é registrada como não atendida, com duração zero

#### Scenario: Aba fechada durante a conversa
- **WHEN** o encerramento não é informado
- **THEN** o sistema finaliza o registro em até 4 horas

### Requirement: Recurso controlado por ambiente
O sistema SHALL executar os efeitos de ligações no Bitrix e na operadora somente
em ambiente que os habilite explicitamente.

#### Scenario: Flag desligada
- **WHEN** o ambiente não habilita ligações
- **THEN** a opção não aparece, nenhum registro é feito no Bitrix e nenhuma
  credencial de chamada é entregue

### Requirement: Recurso liberado por portal
O sistema SHALL oferecer as ligações somente aos portais listados pelo ambiente,
com a possibilidade de liberar todos. Sem lista, nenhum portal SHALL tê-las.

#### Scenario: Portal fora da lista
- **WHEN** um portal não listado abre as configurações de uma linha
- **THEN** a aba Ligações não aparece, a ativação é recusada e nenhuma credencial
  de chamada é entregue

#### Scenario: Todos liberados
- **WHEN** o ambiente libera todos os portais
- **THEN** a aba aparece em toda linha Z-API
