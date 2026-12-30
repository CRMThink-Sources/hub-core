import { describe, expect, it, vi } from 'vitest'
import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { ensureCallBindings } from './ensure-call-bindings'

const urls = {
  pageUrl: 'https://app.test/bitrix/calls',
  apiUrl: 'https://api.test/api/thinkzap-calls',
}

const bitrix = () =>
  vi.fn<BitrixMethodCaller['callMethod']>().mockResolvedValue([])

const calls = (
  callMethod: ReturnType<typeof bitrix>,
  method: string,
): unknown[] =>
  callMethod.mock.calls
    .filter(call => call[0] === method)
    .map(call => call[1] as unknown)

describe('ensureCallBindings', () => {
  it('registra a página de fundo, a aba do cartão e o evento', async () => {
    const callMethod = bitrix()

    await ensureCallBindings({ callMethod }, { enabled: true, ...urls })

    expect(calls(callMethod, 'placement.bind')).toEqual([
      {
        PLACEMENT: 'PAGE_BACKGROUND_WORKER',
        HANDLER: urls.pageUrl,
        OPTIONS: { errorHandlerUrl: `${urls.apiUrl}/events/worker-error` },
      },
      {
        PLACEMENT: 'CALL_CARD',
        HANDLER: `${urls.pageUrl}/card`,
        TITLE: 'ThinkZap',
      },
    ])
    expect(calls(callMethod, 'event.bind')).toEqual([
      expect.objectContaining({
        event: 'ONEXTERNALCALLSTART',
        handler: `${urls.apiUrl}/events/external-call-start`,
        auth_type: '0',
      }),
    ])
  })

  it.each([
    ['flag desligada', { ...urls, enabled: false }],
    ['sem a URL da página', { ...urls, enabled: true, pageUrl: '' }],
    ['sem a URL da api', { ...urls, enabled: true, apiUrl: '' }],
  ])('%s: não chama o Bitrix', async (_, config) => {
    const callMethod = bitrix()

    await ensureCallBindings({ callMethod }, config)

    expect(callMethod).not.toHaveBeenCalled()
  })
})
