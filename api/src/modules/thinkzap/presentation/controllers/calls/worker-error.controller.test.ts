import { describe, expect, it, vi } from 'vitest'
import type { Request } from 'express'

const { apiLogger } = vi.hoisted(() => ({
  apiLogger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

vi.mock('@/shared/infra/logger', () => ({ apiLogger }))

import { WorkerErrorController } from './worker-error.controller'

describe('WorkerErrorController', () => {
  it('registra o aviso sem a credencial', async () => {
    await new WorkerErrorController().perform({
      body: {
        error: 'timeout',
        auth: { domain: 'acme.bitrix24.com.br', access_token: 'SEGREDO' },
      },
    } as Request)

    const logged = JSON.stringify([
      apiLogger.warn.mock.calls,
      apiLogger.error.mock.calls,
    ])
    expect(logged).toContain('acme.bitrix24.com.br')
    expect(logged).not.toContain('SEGREDO')
  })
})
