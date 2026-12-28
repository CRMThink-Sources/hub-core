import { axiosGenesys } from '@/infra/client/axios-genesys'
import type { BX24Auth } from '@/bitrix/types'
import type { WidgetConfig } from '../_components/softphone-panel'

export async function getWidgetConfig(): Promise<WidgetConfig> {
  return (await axiosGenesys().get(
    '/genesys/widget/config',
  )) as unknown as WidgetConfig
}

export type CallActivityPayload = {
  ownerTypeId: number
  ownerId: string
  conversationId: string
  direction: 'Inbound' | 'Outbound'
  phone: string | null
  /** O servidor confere os dois números com o card, como a aba. */
  calledNumber: string | null
  remoteName: string | null
  connectedTime: string | null
  durationSeconds: number
}

export async function registerCallActivity(
  payload: CallActivityPayload,
): Promise<void> {
  await axiosGenesys().post('/genesys/widget/calls', payload, {
    headers: await userTokenHeaders(),
  })
}

export type CallRecording =
  | { status: 'processing' | 'none' }
  | {
      status: 'ready'
      recordings: { id: string; url: string; startTime: string | null }[]
    }

/** O token do usuário deixa o backend conferir, no CRM, se ele vê o card da ligação. */
export async function getCallRecording(
  conversationId: string,
): Promise<CallRecording> {
  return (await axiosGenesys().get(
    `/genesys/widget/calls/${encodeURIComponent(conversationId)}/recording`,
    { headers: await userTokenHeaders() },
  )) as unknown as CallRecording
}

const REFRESH_TIMEOUT_MS = 3000
/** Margem para o token não vencer entre a aba e o Bitrix. */
const EXPIRY_MARGIN_MS = 60_000

/**
 * Token do usuário logado no Bitrix: o backend lê o card com ele para conferir
 * acesso e telefone. A aba fica aberta por horas, e `getAuth` devolve `false`
 * com o token vencido: aí renova.
 */
export async function userTokenHeaders(): Promise<Record<string, string>> {
  const bx24 = window.BX24
  const current = bx24?.getAuth?.()
  const fresh =
    current && current.expires_in - Date.now() > EXPIRY_MARGIN_MS
      ? current
      : await refreshAuth()
  const auth = fresh ?? current

  return auth ? { 'x-bitrix-access-token': auth.access_token } : {}
}

function refreshAuth(): Promise<BX24Auth | null> {
  const bx24 = window.BX24
  if (!bx24?.refreshAuth) return Promise.resolve(null)

  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), REFRESH_TIMEOUT_MS)
    bx24.refreshAuth!(auth => {
      clearTimeout(timer)
      resolve(auth)
    })
  })
}

export function apiErrorMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback
}
