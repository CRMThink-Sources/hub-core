import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { ensureEventBindings } from '@/shared/infra/clients/ensure-event-bindings'
import { ensurePlacementBindings } from '@/shared/infra/clients/ensure-placement-bindings'

export type CallBindingsConfig = {
  enabled: boolean
  /** Página de fundo do front (`/bitrix/calls`). */
  pageUrl: string
  /** Base das rotas de chamada da api (`.../api/thinkzap-calls`). */
  apiUrl: string
}

/** Aba de teste dentro do cartão de ligação. */
export const callCardUrl = (pageUrl: string) => `${pageUrl}/card`

/**
 * Liga o portal às ligações: a página que roda em toda tela e o evento do clique
 * no telefone. Sem a flag ou sem as URLs, não faz nada.
 */
export async function ensureCallBindings(
  client: BitrixMethodCaller,
  { enabled, pageUrl, apiUrl }: CallBindingsConfig,
): Promise<void> {
  if (!enabled || !pageUrl || !apiUrl) return

  const cardUrl = callCardUrl(pageUrl)

  await ensurePlacementBindings(
    client,
    [
      {
        PLACEMENT: 'PAGE_BACKGROUND_WORKER',
        HANDLER: pageUrl,
        // Obrigatório neste placement: sem ele o Bitrix recusa o registro.
        OPTIONS: { errorHandlerUrl: `${apiUrl}/events/worker-error` },
      },
      { PLACEMENT: 'CALL_CARD', HANDLER: cardUrl, TITLE: 'ThinkZap' },
    ],
    [pageUrl, cardUrl],
  )

  await ensureEventBindings(client, [
    {
      event: 'ONEXTERNALCALLSTART',
      handler: `${apiUrl}/events/external-call-start`,
    },
  ])
}
