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

/**
 * Liga o portal às ligações: a página que roda em toda tela e o evento do clique
 * no telefone. Sem a flag ou sem as URLs, não faz nada.
 */
export async function ensureCallBindings(
  client: BitrixMethodCaller,
  { enabled, pageUrl, apiUrl }: CallBindingsConfig,
): Promise<void> {
  if (!enabled || !pageUrl || !apiUrl) return

  await ensurePlacementBindings(
    client,
    [
      {
        PLACEMENT: 'PAGE_BACKGROUND_WORKER',
        HANDLER: pageUrl,
        // Obrigatório neste placement: sem ele o Bitrix recusa o registro.
        OPTIONS: { errorHandlerUrl: `${apiUrl}/events/worker-error` },
      },
    ],
    [pageUrl],
  )

  await ensureEventBindings(client, [
    {
      event: 'ONEXTERNALCALLSTART',
      handler: `${apiUrl}/events/external-call-start`,
    },
  ])
}
