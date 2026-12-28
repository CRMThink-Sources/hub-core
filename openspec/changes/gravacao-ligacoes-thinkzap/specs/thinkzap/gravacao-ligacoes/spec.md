# Spec Delta

## Purpose

Permite que o cliente ouça, na própria ligação registrada no Bitrix24, a conversa
feita pela linha Z-API do ThinkZap.

## ADDED Requirements

### Requirement: Gravação habilitada por linha
O sistema SHALL oferecer a chave "Gravar ligações" em linhas com ligações ativas,
desligada por padrão, e SHALL avisar quem a liga de que é preciso informar a
outra parte sobre a gravação.

#### Scenario: Padrão
- **WHEN** uma linha ativa as ligações
- **THEN** a gravação continua desligada

#### Scenario: Gravação desligada
- **WHEN** chega a gravação de uma chamada de linha com a chave desligada
- **THEN** nada é anexado no Bitrix

### Requirement: Gravação anexada à ligação
Com a chave ligada, o sistema SHALL anexar o áudio à ligação correspondente no
Bitrix, uma única gravação por chamada, tanto recebida quanto efetuada.

#### Scenario: Conversa encerrada
- **WHEN** a operadora informa o fim de uma chamada com gravação
- **THEN** a ligação no Bitrix passa a ter o áudio

#### Scenario: Ligação ainda não encerrada no Bitrix
- **WHEN** a gravação chega antes de o registro ser encerrado, ou o encerramento
  nunca é informado pelo navegador
- **THEN** o sistema encerra o registro com a duração informada e anexa o áudio

#### Scenario: Falha ao anexar
- **WHEN** o Bitrix não aceita o áudio
- **THEN** o sistema tenta de novo e, esgotadas as tentativas, registra a falha
  sem expor o link

#### Scenario: Aviso sem gravação
- **WHEN** a chamada não foi atendida ou o aviso não traz gravação
- **THEN** nada é anexado e nenhuma falha é registrada

#### Scenario: Chamada desconhecida
- **WHEN** o aviso se refere a uma chamada que o ThinkZap não registrou
- **THEN** ele é ignorado

### Requirement: Chamada perdida não fica aberta
O sistema SHALL encerrar como não atendida a chamada informada como perdida cujo
registro continue aberto.

#### Scenario: Todos ignoraram
- **WHEN** todos os atendentes ignoram e quem ligou desiste
- **THEN** a ligação fica registrada como não atendida

### Requirement: Link da gravação protegido
O sistema MUST NOT escrever o link da gravação em logs nem em históricos visíveis.

#### Scenario: Falha no processamento
- **WHEN** o processamento de um aviso com gravação falha
- **THEN** o registro da falha não contém o link

### Requirement: Notificação de enviadas acompanha as ligações
O sistema SHALL manter ligada na operadora a notificação das mensagens enviadas
pelo próprio número enquanto a linha usar ligações ou espelhamento do aparelho.

#### Scenario: Ativar ligações
- **WHEN** as ligações de uma linha são ativadas
- **THEN** a notificação é ligada, e se a operadora recusar, nada é gravado

#### Scenario: Desligar o espelhamento com ligações ativas
- **WHEN** o espelhamento é desligado numa linha com ligações
- **THEN** a notificação continua ligada e as mensagens do aparelho deixam de ser
  espelhadas

#### Scenario: Desligar os dois
- **WHEN** ligações e espelhamento ficam desligados
- **THEN** a notificação é desligada
