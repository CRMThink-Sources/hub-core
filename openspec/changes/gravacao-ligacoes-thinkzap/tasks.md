# Tasks

## 1. Validações

- [ ] 1.1 Anexar, numa ligação de teste, um `callRecordingUrl` recente com `telephony.externalCall.attachRecord` e ouvir no CRM; anotar no design.md (se recusar, usar a alternativa da decisão 4)
- [ ] 1.2 Conferir em uma efetuada e uma recebida que o `callId` do aviso é o `zapiCallId` gravado; anotar no design.md

## 2. Configuração da linha

- [x] 2.1 Adicionar `callRecordingEnabled` às configurações, ao schema, ao controller e ao mapper; testes passam com padrão desligado
- [x] 2.2 Ligar `notifySentByMe` por espelhamento OU ligações em `update-line-settings`; testes cobrem os três cenários da spec e a falha na Z-API
- [x] 2.3 Criar a chave "Gravar ligações" na aba Ligações, com o aviso de consentimento em pt/en/es; `yarn test` e `yarn lint` do front passam

## 3. Avisos e gravação

- [x] 3.1 Desviar os `CALL_*` no handler para o job `call-event`, com `jobId` próprio, atraso e tentativas; testes cobrem `fromMe` verdadeiro e falso e `CALL_RECEIVED` inalterado
- [x] 3.2 Buscar a chamada por instância e `callId` no repositório; teste cobre achada e desconhecida
- [x] 3.3 Adicionar `attachRecord` à telefonia e o caso de uso que encerra o que ficou aberto e anexa; testes cobrem cada cenário da spec, inclusive repetição
- [x] 3.4 Remover o link do job concluído e da captura de falhas; testes verificam que ele não aparece em log nem na falha

## 4. Validação integrada

- [ ] 4.1 Em homologação: efetuada e recebida com a chave ligada (áudio no CRM), uma com a chave desligada (sem áudio), aba fechada durante a conversa, e todos ignorando (não atendida)
