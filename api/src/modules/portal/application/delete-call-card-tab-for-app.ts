import { env } from '@/config/env'
import { callCardUrl } from '@/modules/thinkzap/application/calls/ensure-call-bindings'
import { listPlacementBindings } from '@/shared/infra/clients/ensure-placement-bindings'
import { resolveBitrixClientForApp } from './resolve-bitrix-client-for-app'

export type DeleteCallCardTabForAppOutput = {
  result: 'deleted' | 'not_found'
}

/** Tira só a aba do cartão; a página de fundo e o evento continuam ligando. */
export async function deleteCallCardTabForApp(
  appId: string,
): Promise<DeleteCallCardTabForAppOutput> {
  const { client } = await resolveBitrixClientForApp(appId)
  const handler = callCardUrl(env.bitrix.calls?.pageUrl ?? '')
  const installed = await listPlacementBindings(client)

  if (
    !installed.some(
      entry => entry.placement === 'CALL_CARD' && entry.handler === handler,
    )
  ) {
    return { result: 'not_found' }
  }

  await client.callMethod('placement.unbind', {
    PLACEMENT: 'CALL_CARD',
    HANDLER: handler,
  })

  return { result: 'deleted' }
}
