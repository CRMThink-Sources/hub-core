# Tasks

## 1. Validações que sustentam o desenho

- [ ] 1.1 Conferir que uma instância não alterada e uma recém-criada aceitam chamada, e confirmar com a Z-API o custo e se é cobrado por instância; registrar no design.md
- [ ] 1.2 Publicar a permissão `telephony` no app de homologação e verificar que `telephony.externalLine.add` responde sem erro de escopo
- [x] 1.3 Com um protótipo descartável em `PAGE_BACKGROUND_WORKER`, verificar microfone, áudio nos dois sentidos e eventos do cartão em chamada recebida (`register`) e efetuada (clique no CRM); anotar no design.md

## 2. Configuração da linha

- [x] 2.1 Criar `THINKZAP_CALLS_ENABLED` em `config/env.ts` e `.env.example`; verificar com `yarn check-types`
- [x] 2.2 Adicionar `callsEnabled` e `callAgentUserIds` às configurações do conector, recusando HubMessage e lista vazia; testes do schema e de `update-line-settings` passam
- [ ] 2.3 Registrar a linha externa no Bitrix na ativação, sem gravar se falhar; testes cobrem sucesso, falha e flag desligada
- [ ] 2.4 Adicionar o bloco Ligações na aba de ajustes, com seleção de atendentes e textos pt/en/es; testes do front e `yarn lint` passam

## 3. Servidor de chamadas

- [x] 3.1 Criar migration e repositório de `ThinkzapCall` com as chaves únicas; `yarn prisma:generate` e testes de idempotência passam
- [x] 3.2 Autenticar as rotas de chamada pelo access token do Bitrix; testes recusam identidade não confirmada e não atendente
- [x] 3.3 Criar a rota do token de chamada, com o corpo fora do log; teste verifica que o token não aparece no log
- [x] 3.4 Registrar, mostrar, esconder e finalizar chamadas na telefonia a partir dos eventos; testes cobrem duplicados, nono dígito, atendida e não atendida
- [x] 3.5 Tratar `ONEXTERNALCALLSTART` confirmando no Bitrix o access token do evento e publicar na sala autenticada do usuário; testes cobrem token inválido e usuário sem permissão
- [ ] 3.6 Finalizar chamadas sem encerramento em até 4 horas; teste com relógio simulado passa

## 4. Página de fundo

- [ ] 4.1 Criar a página leve, que sai em silêncio para quem não atende linha; verificar na aba de rede que o SDK não é carregado nesse caso
- [ ] 4.2 Eleger uma aba líder e conectar uma vez por linha, com token novo a cada reconexão; testes da eleição e da reconexão passam
- [ ] 4.3 Ligar o SDK (versão fixa) ao cartão: atender, desligar, microfone, cronômetro e erros de número e de microfone; testes do mapeamento de estados passam

## 5. Instalação

- [ ] 5.1 Registrar placement (com `errorHandlerUrl`) e evento no instalador, sob a flag; testes do instalador passam
- [ ] 5.2 Criar ação no backoffice para registrar em portais instalados e documentar a reautorização no `DEPLOY.md`; verificar a ação em homologação

## 6. Validação integrada

- [ ] 6.1 Em homologação: ligar pelo CRM, receber com dois atendentes e várias abas, recusar, número sem WhatsApp e fechar a aba no meio; conferir uma atividade por chamada no CRM
