import {
  makeErrorCatalog,
  type ErrorMeta,
} from '@/shared/domain/errors/error-catalog'

// Fonte única dos errorCode do genesys. Via A (exceção que borbulha pro funil
// HTTP) usa genesysError(); via B/C (desfecho logado sem exceção) usa
// logGenesysError(). Todo code aqui tem runbook em
// mcp/kb/runbooks/hubcore/genesys/<area>/<causa>.md (cruzado por teste).
// errorCode é contrato — estável, nunca renomear.
//
// Categorias: integration (terceiro falhou) · auth · validation (entrada ruim) ·
// internal (bug/estado nosso) · config (ambiente/instalação incompleta).
export const GENESYS_ERRORS = {
  'genesys.app.context_missing': {
    category: 'validation',
    userCause: 'Não foi possível identificar a instalação na sua sessão.',
    remediation:
      'Recarregar o app dentro do portal; se persistir, reinstalar o app e reabrir.',
    retriable: false,
    httpStatus: 400,
  },
  'genesys.config.missing_placement_url': {
    category: 'config',
    userCause:
      'O ambiente não sabe em que endereço abrir a aba do Genesys no card, então a instalação parou.',
    remediation:
      'Definir APP_URL (ou FRONT_URL) no ambiente da API com o endereço público do front e reinstalar o app no portal.',
    retriable: false,
    httpStatus: 500,
  },
  'genesys.auth.invalid_credentials': {
    category: 'auth',
    userCause:
      'O Genesys recusou o client id e o secret informados na tela de configuração.',
    remediation:
      'Conferir client id, secret e região no portal do Genesys; o client precisa ser do tipo Client Credentials.',
    retriable: false,
    httpStatus: 400,
  },
  'genesys.auth.missing_permission': {
    category: 'auth',
    userCause:
      'A credencial é válida, mas a função atribuída a ela não tem permissão para o que o conector precisa ler.',
    remediation:
      'No Genesys, atribuir ao OAuth client uma função com as permissões de conversa, gravação e analytics; para WhatsApp, também respostas prontas e integrações de mensagem.',
    retriable: false,
    httpStatus: 403,
  },
  'genesys.auth.admin_required': {
    category: 'auth',
    userCause:
      'Só administradores do portal Bitrix24 podem ver e alterar a configuração do conector Genesys.',
    remediation:
      'Pedir a um administrador do portal para abrir a configuração; se o usuário já é admin, fechar e reabrir o app para renovar a sessão.',
    retriable: false,
    httpStatus: 403,
  },
  'genesys.bitrix.unavailable': {
    category: 'integration',
    userCause:
      'O Bitrix24 não respondeu ao conferir o card; nada foi registrado nem enviado.',
    remediation:
      'Tentar de novo em alguns segundos; se persistir, verificar instabilidade ou limite de requisições do portal.',
    retriable: true,
    httpStatus: 502,
  },
  'genesys.card.not_visible': {
    category: 'auth',
    userCause:
      'Não foi possível confirmar, com o seu usuário do Bitrix24, que você tem acesso a este card.',
    remediation:
      'Recarregar a aba do card; se persistir, conferir as permissões de CRM do usuário para esse card.',
    retriable: false,
    httpStatus: 403,
  },
  'genesys.call.number_mismatch': {
    category: 'validation',
    userCause:
      'O número desta ligação não é um telefone do card, então ela não foi registrada aqui.',
    remediation:
      'Registrar a ligação no card do cliente que ligou; se o número é dele, cadastrar o telefone no card.',
    retriable: false,
    httpStatus: 422,
  },
  'genesys.whatsapp.number_not_in_card': {
    category: 'validation',
    userCause: 'O WhatsApp só é enviado para um telefone cadastrado no card.',
    remediation:
      'Cadastrar o número no card (ou no contato/empresa do negócio) e enviar de novo.',
    retriable: false,
    httpStatus: 422,
  },
  'genesys.whatsapp.send_unconfirmed': {
    category: 'integration',
    userCause:
      'O Genesys não respondeu a tempo e não dá para saber se a mensagem saiu.',
    remediation:
      'Antes de reenviar, conferir no Genesys ou com o cliente se a mensagem chegou; reenviar sem conferir pode duplicar o envio.',
    retriable: false,
    httpStatus: 502,
  },
  'genesys.recording.not_visible': {
    category: 'auth',
    userCause:
      'A gravação só abre para quem vê, no CRM, o card em que a ligação foi registrada.',
    remediation:
      'Abrir a gravação pelo link "Ouvir gravação" na atividade do card; se o usuário deveria ver o card, conferir as permissões de CRM dele no Bitrix24.',
    retriable: false,
    httpStatus: 403,
  },
  'genesys.auth.token_missing': {
    category: 'integration',
    userCause:
      'O Genesys respondeu à autenticação sem devolver o token de acesso.',
    remediation:
      'Tentar de novo; se persistir, conferir no painel do Genesys se o OAuth client continua ativo.',
    retriable: true,
    httpStatus: 502,
  },
  'genesys.api.request_failed': {
    category: 'integration',
    userCause:
      'O Genesys respondeu com erro a um pedido do CRMThink e a operação não foi concluída.',
    remediation:
      'Ler o status e a mensagem do Genesys no log; conferir a região configurada e o estado da org.',
    retriable: true,
    httpStatus: 502,
  },
  'genesys.call.enrichment_unavailable': {
    category: 'integration',
    userCause:
      'O Genesys não devolveu os detalhes da ligação a tempo, então o card ficou só com os dados básicos.',
    remediation:
      'Conferir se a conversa existe no Genesys e se o OAuth client lê conversas e analytics; o card básico continua válido.',
    retriable: false,
    httpStatus: 502,
  },
  'genesys.config.not_found': {
    category: 'config',
    userCause:
      'Ninguém preencheu a credencial do Genesys nesta instalação ainda.',
    remediation:
      'Orientar o parceiro a preencher a tela de configuração do app Genesys.',
    retriable: false,
    httpStatus: 404,
  },
  'genesys.api.rate_limited': {
    category: 'integration',
    userCause:
      'O Genesys pediu para o CRMThink esperar: muitos pedidos em pouco tempo.',
    remediation:
      'Aguardar alguns segundos e tentar de novo; se for constante, verificar se outra integração consome a mesma credencial.',
    retriable: true,
    httpStatus: 429,
  },
  'genesys.whatsapp.not_configured': {
    category: 'config',
    userCause:
      'O envio de WhatsApp não está configurado: falta a credencial de servidor ou o número remetente.',
    remediation:
      'Na tela de configuração do app, preencher client id e secret e escolher o número de WhatsApp.',
    retriable: false,
    httpStatus: 409,
  },
  'genesys.whatsapp.integration_not_found': {
    category: 'config',
    userCause:
      'O número de WhatsApp escolhido não existe na org do Genesys da credencial.',
    remediation:
      'Recarregar a tela de configuração e escolher um número da lista; conferir se a credencial é da org certa.',
    retriable: false,
    httpStatus: 400,
  },
  'genesys.whatsapp.template_not_found': {
    category: 'validation',
    userCause:
      'O template escolhido não está mais cadastrado no Genesys como resposta pronta de WhatsApp.',
    remediation:
      'Recarregar a aba de WhatsApp e escolher o template de novo; se sumiu, conferir o cadastro no Genesys.',
    retriable: false,
    httpStatus: 404,
  },
  'genesys.whatsapp.invalid_parameter': {
    category: 'validation',
    userCause:
      'Alguma variável do template está vazia ou tem quebra de linha, tabulação ou espaços demais, o que o WhatsApp recusa.',
    remediation:
      'Preencher todas as variáveis com texto em uma linha só e tentar de novo.',
    retriable: false,
    httpStatus: 400,
  },
  'genesys.whatsapp.invalid_address': {
    category: 'validation',
    userCause:
      'O Genesys recusou o telefone de destino como número de WhatsApp.',
    remediation:
      'Conferir no card se o telefone tem DDD e número completos; o envio usa 55 + DDD + número.',
    retriable: false,
    httpStatus: 400,
  },
  'genesys.whatsapp.template_not_approved': {
    category: 'integration',
    userCause:
      'O WhatsApp recusou a mensagem porque o template não está aprovado na Meta com esse nome e idioma.',
    remediation:
      'No WhatsApp Manager, conferir se o template está aprovado, com nome idêntico ao do Genesys e idioma Portuguese (BR).',
    retriable: false,
    httpStatus: 502,
  },
  'genesys.whatsapp.marketing_limited': {
    category: 'integration',
    userCause:
      'A Meta segurou a mensagem: o número do cliente atingiu o limite de templates de marketing.',
    remediation:
      'Pedir para o cliente mandar uma mensagem ao número da empresa antes, usar um template da categoria utilidade ou tentar outro número.',
    retriable: false,
    httpStatus: 502,
  },
  'genesys.whatsapp.delivery_failed': {
    category: 'integration',
    userCause:
      'O Genesys aceitou o envio, mas o WhatsApp não entregou a mensagem.',
    remediation:
      'Ler o motivo na atividade do card; conferir se o número tem WhatsApp e se a conta do número remetente está ativa.',
    retriable: false,
    httpStatus: 502,
  },
  'genesys.whatsapp.attributes_failed': {
    category: 'integration',
    userCause:
      'A mensagem foi enviada, mas o Genesys não gravou os dados do disparo (campanha, CNPJ, responsável) na conversa.',
    remediation:
      'A mensagem chegou normalmente; quando o cliente responder, o atendimento pode não ver a campanha. Conferir permissão de conversa de mensagem no OAuth client.',
    retriable: true,
    httpStatus: 502,
  },
} as const satisfies Record<string, ErrorMeta>

export type GenesysErrorCode = keyof typeof GENESYS_ERRORS

const catalog = makeErrorCatalog(GENESYS_ERRORS)
// Via A: exceção que borbulha pro funil. Via B/C: desfecho não-exceção logado.
export const genesysError = catalog.appError
export const logGenesysError = catalog.logError
