---
category: auth
audience: suporte
summary: Um usuário que não é administrador do portal tentou abrir ou salvar a configuração do conector Genesys.
---
# genesys.auth.admin_required

## O que significa
A configuração do conector Genesys guarda a credencial de servidor, o token usado pelo Genesys para falar com o CRMThink e o número remetente do WhatsApp. Por isso, só administradores do portal Bitrix24 conseguem ver ou alterar essa tela. As abas "Genesys - Ligação" e "Genesys - WhatsApp" do card continuam abertas para todos.

## Causa provável
- **Usuário comum abriu a configuração**: a pessoa não é administradora do portal.
- **Virou admin há pouco tempo**: a sessão aberta ainda é a de antes da mudança.

## Como verificar
1. No Bitrix24, confira se o usuário aparece como administrador do portal.
2. Se aparece, veja se ele recebeu o acesso depois de abrir o app.

## Como resolver
1. Se não é administrador, peça a um administrador do portal para fazer a configuração.
2. Se já é administrador, feche o app, recarregue a página do Bitrix24 e abra o app de novo.

## Quando escalar
Se um administrador do portal recebe esse erro mesmo depois de reabrir o app, acione a equipe de desenvolvimento. Anexe: `traceKey`, `código de erro: genesys.auth.admin_required` e domínio do parceiro.
