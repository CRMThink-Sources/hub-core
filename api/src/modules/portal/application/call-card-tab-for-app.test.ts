import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { deleteCallCardTabForApp } from './delete-call-card-tab-for-app'
import { registerCallBindingsForApp } from './register-call-bindings-for-app'

const { findUnique, config } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  config: {
    thinkzapCallsEnabled: true,
    bitrix: {
      calls: {
        pageUrl: 'https://app.test/bitrix/calls',
        apiUrl: 'https://api.test/api/thinkzap-calls',
      },
    },
  },
}))

const callMethod = vi.fn<BitrixMethodCaller['callMethod']>()
const card = 'https://app.test/bitrix/calls/card'

vi.mock('@/config/prisma.js', () => ({ prisma: { app: { findUnique } } }))
vi.mock('@/config/env', () => ({ env: config }))
vi.mock('@/shared/infra/logger', () => ({ logger: { info: vi.fn() } }))
vi.mock('@/shared/app-catalog/app-catalog', () => ({
  thinkzapAppCodeId: () => 'thinkzap',
}))
vi.mock('./resolve-bitrix-client-for-app', () => ({
  resolveBitrixClientForApp: vi.fn(() =>
    Promise.resolve({ client: { callMethod } }),
  ),
}))

const methods = () => callMethod.mock.calls.map(call => call[0])

beforeEach(() => {
  callMethod.mockReset().mockResolvedValue([])
  findUnique.mockReset().mockResolvedValue({ appCodeId: 'thinkzap' })
  config.thinkzapCallsEnabled = true
})

describe('registerCallBindingsForApp', () => {
  it('registra a página de fundo, a aba e o evento', async () => {
    await expect(registerCallBindingsForApp('app-1')).resolves.toEqual({
      result: 'registered',
    })

    expect(callMethod).toHaveBeenCalledWith(
      'placement.bind',
      expect.objectContaining({ PLACEMENT: 'CALL_CARD', HANDLER: card }),
    )
    expect(methods()).toContain('event.bind')
  })

  it('não registra nada com as ligações desligadas no ambiente', async () => {
    config.thinkzapCallsEnabled = false

    await expect(registerCallBindingsForApp('app-1')).resolves.toEqual({
      result: 'disabled',
    })
    expect(callMethod).not.toHaveBeenCalled()
  })

  it('recusa instalação que não é do ThinkZap', async () => {
    findUnique.mockResolvedValue({ appCodeId: 'outro' })

    await expect(registerCallBindingsForApp('app-1')).rejects.toThrow(
      'not installed',
    )
    expect(callMethod).not.toHaveBeenCalled()
  })
})

describe('deleteCallCardTabForApp', () => {
  it('tira só a aba do cartão', async () => {
    callMethod.mockResolvedValueOnce([
      { placement: 'CALL_CARD', handler: card },
    ])

    await expect(deleteCallCardTabForApp('app-1')).resolves.toEqual({
      result: 'deleted',
    })
    expect(methods()).toEqual(['placement.get', 'placement.unbind'])
  })

  it('não mexe na aba de outro app', async () => {
    callMethod.mockResolvedValueOnce([
      { placement: 'CALL_CARD', handler: 'https://outro.test/card' },
    ])

    await expect(deleteCallCardTabForApp('app-1')).resolves.toEqual({
      result: 'not_found',
    })
    expect(methods()).toEqual(['placement.get'])
  })
})
