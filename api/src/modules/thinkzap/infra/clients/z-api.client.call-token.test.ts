import { describe, expect, it, vi } from 'vitest'
import axios from 'axios'
import { attachProviderHttpLogging } from '@/shared/infra/clients/provider-http-logging'

const { debug, error } = vi.hoisted(() => ({
  debug: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/shared/infra/logger', () => ({ apiLogger: { debug, error } }))

describe('log do token de chamada', () => {
  it('não registra o token devolvido pela Z-API', async () => {
    const http = axios.create({
      adapter: config =>
        Promise.resolve({
          data: { token: 'ek-SEGREDO' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }),
    })
    attachProviderHttpLogging(http, 'ZAPI')

    await http.get('https://api.z-api.io/instances/i/token/t/call-token')

    expect(debug).toHaveBeenCalledOnce()
    expect(JSON.stringify(debug.mock.calls)).not.toContain('ek-SEGREDO')
  })
})
