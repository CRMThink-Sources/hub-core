# Spec Delta

## Purpose

Mostra ao operador, no chat do canal aberto do Bitrix24, a reação que o contato faz a uma mensagem no WhatsApp. Assim a resposta tácita ("ok", "gostei", "obrigado") deixa de se perder no Contact Center.

## ADDED Requirements

### Requirement: Reação do contato aparece na mensagem do Bitrix
Quando o contato reage, numa conversa individual de uma linha não oficial (Z-API), a uma mensagem que o sistema conhece, o sistema SHALL aplicar a reação equivalente na mensagem correspondente do chat do canal aberto no Bitrix24. A reação SHALL aparecer como reação da mensagem, e o sistema SHALL NOT criar mensagem nova no chat por causa dela.

#### Scenario: Contato reage a mensagem do operador
- **WHEN** o contato reage com 👍 a uma mensagem que o operador enviou pelo canal aberto
- **THEN** a mensagem do operador no chat do Bitrix passa a exibir a reação de curtir e nenhuma mensagem nova aparece no chat

#### Scenario: Contato reage a mensagem que ele mesmo enviou
- **WHEN** o contato reage com ❤️ a uma mensagem que ele enviou antes e que está gravada com o id da mensagem do Bitrix
- **THEN** a mensagem no chat do Bitrix passa a exibir a reação de coração

### Requirement: Emoji do WhatsApp vira reação equivalente do Bitrix
O sistema SHALL traduzir o emoji da reação do WhatsApp para a reação equivalente que o Bitrix24 oferece. A tradução SHALL ignorar variações do mesmo emoji que não mudam o significado (seletor de apresentação e tom de pele). Um emoji sem equivalente SHALL NOT gerar reação nem erro: o evento é encerrado e o motivo fica registrado.

#### Scenario: Emoji com equivalente
- **WHEN** o contato reage com 😂
- **THEN** a mensagem no Bitrix exibe a reação "rindo até chorar"

#### Scenario: Emoji com variação de tom de pele
- **WHEN** o contato reage com 👍🏽
- **THEN** a mensagem no Bitrix exibe a mesma reação de curtir que 👍 produziria

#### Scenario: Emoji sem equivalente
- **WHEN** o contato reage com um emoji que o Bitrix não oferece como reação
- **THEN** nenhuma reação é aplicada, o evento termina sem falha e o log do job registra o emoji recebido

### Requirement: Trocar a reação substitui a anterior
Quando o contato troca a reação que já tinha dado à mesma mensagem, o sistema SHALL deixar na mensagem do Bitrix apenas a reação nova. A mensagem SHALL NOT ficar com a antiga e a nova ao mesmo tempo.

#### Scenario: Contato troca 👍 por ❤️
- **WHEN** o contato, que já tinha reagido com 👍, reage de novo com ❤️ à mesma mensagem
- **THEN** a mensagem no Bitrix exibe só a reação de coração

### Requirement: Remover a reação no WhatsApp a remove no Bitrix
Quando o contato remove a reação que tinha dado, o sistema SHALL remover da mensagem do Bitrix a reação que ele aplicou. Remover uma reação que o sistema nunca aplicou SHALL NOT gerar erro.

#### Scenario: Contato remove a reação
- **WHEN** o contato, que tinha reagido com 👍, remove a reação no WhatsApp
- **THEN** a mensagem no Bitrix deixa de exibir a reação

#### Scenario: Remoção de reação que nunca foi aplicada
- **WHEN** o contato remove uma reação que o sistema ignorou por falta de equivalente ou de id da mensagem
- **THEN** nenhuma chamada de remoção é feita ao Bitrix e o evento termina sem falha

### Requirement: Reação que não pode ser replicada termina sem falha
Quando a reação não puder ser replicada, o sistema SHALL encerrar o evento sem falha do job e sem reentrega do webhook, registrando o motivo na aba Logs do job. Os casos são: a mensagem reagida não está gravada, a mensagem está gravada sem o id da mensagem do Bitrix, a conversa é de grupo, e a linha não existe ou não está ativa. A reação SHALL NOT ser aplicada em outra mensagem como aproximação.

#### Scenario: Mensagem reagida desconhecida
- **WHEN** a reação chega para um id de mensagem que não está gravado
- **THEN** nenhuma reação é aplicada e o log do job diz que a mensagem não foi encontrada

#### Scenario: Mensagem sem id do Bitrix
- **WHEN** a reação chega para uma mensagem gravada sem o id da mensagem do Bitrix (por exemplo, enviada por widget ou robô)
- **THEN** nenhuma reação é aplicada e o log do job diz que a mensagem não tem id no Bitrix

#### Scenario: Reação em grupo
- **WHEN** a reação chega de uma conversa em grupo
- **THEN** nenhuma reação é aplicada e o log do job registra que reação em grupo não é replicada

### Requirement: Falha do Bitrix ao reagir não derruba o processamento
Quando o Bitrix recusar aplicar ou remover a reação, inclusive com resposta de sucesso HTTP que traz erro no corpo, o sistema SHALL registrar o erro e a resposta do Bitrix e SHALL NOT repetir o evento nem impedir o processamento das demais mensagens. A reação que o sistema acredita ter aplicada SHALL refletir apenas o que o Bitrix aceitou.

#### Scenario: Bitrix recusa a reação
- **WHEN** o Bitrix responde com erro ao aplicar a reação
- **THEN** o erro fica registrado com a resposta do Bitrix, o evento termina sem reentrega e nenhuma reação é considerada aplicada

### Requirement: Reação não é tratada como mensagem
O sistema SHALL reconhecer o evento de reação do WhatsApp como reação e SHALL NOT entregá-lo ao fluxo de mensagem recebida. Uma reação SHALL NOT criar linha de mensagem, mensagem no canal aberto, nem abrir ou reabrir conversa.

#### Scenario: Evento de reação não gera mensagem
- **WHEN** chega um evento de reação do WhatsApp
- **THEN** nenhuma mensagem é criada no canal aberto e nenhuma linha de mensagem nova é gravada

#### Scenario: Reação feita pelo próprio aparelho
- **WHEN** chega a reação que o próprio número da linha fez pelo aparelho
- **THEN** o evento é descartado sem efeito no Bitrix e sem criar mensagem
