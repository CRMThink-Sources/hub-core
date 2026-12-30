import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { ensureEventBindings } from '@/shared/infra/clients/ensure-event-bindings'
import { ensurePlacementBindings } from '@/shared/infra/clients/ensure-placement-bindings'

/** `LINE_NUMBER` que volta no `ONEXTERNALCALLSTART` quando a linha é a nossa. */
export const GENESYS_LINE_NUMBER = 'GENESYS'

export type CallCardBindingsConfig = {
  name: string
  /** Aba do card de chamada no front (`/widgets/genesys/chamada`). */
  tabUrl: string
  /** Handler do evento do clique (`.../api/genesys-calls/events/...`). */
  eventUrl: string
}

/**
 * Linha externa, evento do clique e aba do card de chamada. A linha só passa a
 * receber os cliques quando o admin a escolhe como número padrão de saída.
 */
export async function ensureCallCardBindings(
  client: BitrixMethodCaller,
  { name, tabUrl, eventUrl }: CallCardBindingsConfig,
): Promise<void> {
  try {
    await client.callMethod('telephony.externalLine.add', {
      NUMBER: GENESYS_LINE_NUMBER,
      NAME: name,
      // A ligação é sempre de um card aberto: criar lead pelo número só duplicaria.
      CRM_AUTO_CREATE: 'N',
    })
  } catch (error) {
    // O Bitrix não dá código próprio: o "já existe" é o texto.
    const description = (error as { description?: string }).description
    const text = `${description ?? ''} ${(error as Error).message}`
    if (!/line already exists/i.test(text)) throw error
  }

  await ensureEventBindings(client, [
    { event: 'ONEXTERNALCALLSTART', handler: eventUrl },
  ])

  await ensurePlacementBindings(
    client,
    [
      {
        PLACEMENT: 'CALL_CARD',
        HANDLER: tabUrl,
        TITLE: name,
        LANG_ALL: { pt: { TITLE: name }, en: { TITLE: name } },
      },
    ],
    [tabUrl],
  )
}
