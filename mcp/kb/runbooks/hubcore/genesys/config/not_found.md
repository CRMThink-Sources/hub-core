---
category: config
audience: suporte
summary: Ninguém preencheu a credencial do Genesys nesta instalação ainda.
---
# genesys.config.not_found

## O que significa
O app Genesys está instalado no portal do Bitrix24, mas a segunda metade da configuração nunca foi feita: ninguém informou a credencial da conta Genesys do parceiro. Sem ela o CRMThink não tem como se autenticar no Genesys, então nenhuma conversa é lida e nada aparece nos cards.

## Causa provável
- **Instalação recém-feita**: instalar o app registra a aba nos cards, mas a credencial é digitada depois, numa tela separada. É o estado normal logo após a instalação.
- **Configuração nunca concluída**: o parceiro abriu a tela, não tinha a credencial em mãos e não voltou.

## Como verificar
1. Peça ao parceiro para abrir o app Genesys no portal e olhar a tela de Configurações.
2. Se o item "Genesys Cloud" estiver marcado como pendente, a causa está confirmada — não é falha, é etapa que falta.

## Como resolver
1. Oriente o parceiro a criar no Genesys um OAuth client do tipo Client Credentials, porque é esse par de credenciais que autoriza o CRMThink a ler as conversas.
2. Peça para atribuir a esse client uma função com permissão de conversa, gravação e analytics, já que sem função a credencial é aceita mas não enxerga nada.
3. Oriente-o a colar client id, secret e região na tela de Configurações do app e salvar — o CRMThink valida na hora e o item passa a configurado.

## Quando escalar
Se o parceiro preencher e o item continuar pendente, o caso deixa de ser este erro: siga pelo código que aparecer no log ao salvar. Se nenhum aparecer, acione a equipe de desenvolvimento com `traceKey`, domínio do parceiro e horário.
