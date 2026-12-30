import { GENESYS_LINE_NUMBER } from './ensure-call-card-bindings'

export type CallCardInstallation = { domain: string; appId: string }

export type CallCardDeps = {
  /** Instalação ativa do Genesys no portal; `null` quando não há. */
  findInstallation(domain: string): Promise<CallCardInstallation | null>
  /** `null` = o Bitrix não confirmou o token. */
  currentUserId(domain: string, accessToken: string): Promise<string | null>
  showCallCard(
    domain: string,
    accessToken: string,
    callId: string,
    userId: string,
  ): Promise<void>
}

export type CrmPhoneClick = {
  domain: string
  accessToken: string
  userId: string
  lineNumber: string
  callId: string
}

export type CallCardResult = {
  handled: boolean
  reason?: 'other_line' | 'not_installed' | 'identity_unconfirmed'
}

/**
 * Clique no telefone do CRM com a linha do Genesys como saída padrão.
 *
 * O `CALL_ID` já vem registrado pelo clique; falta só abrir o card de chamada
 * para quem clicou, e a aba do Genesys dentro dele disca. A rota é pública: o
 * token do evento só vale se o Bitrix confirmar que é de quem clicou, no portal
 * gravado na instalação, nunca no host enviado.
 */
export async function showCallCard(
  deps: CallCardDeps,
  click: CrmPhoneClick,
): Promise<CallCardResult> {
  if (click.lineNumber !== GENESYS_LINE_NUMBER) {
    return { handled: false, reason: 'other_line' }
  }

  const installation = await deps.findInstallation(click.domain)
  if (!installation) return { handled: false, reason: 'not_installed' }

  const userId = await deps.currentUserId(
    installation.domain,
    click.accessToken,
  )
  if (!userId || userId !== click.userId) {
    return { handled: false, reason: 'identity_unconfirmed' }
  }

  await deps.showCallCard(
    installation.domain,
    click.accessToken,
    click.callId,
    userId,
  )
  return { handled: true }
}
