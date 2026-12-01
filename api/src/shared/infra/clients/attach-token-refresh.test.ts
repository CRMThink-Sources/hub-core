import axios, { AxiosError, type AxiosAdapter } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import { attachTokenRefresh, isExpiredTokenError } from './attach-token-refresh'

function bitrixError(status: number, error: string) {
  return (config: Parameters<AxiosAdapter>[0]) =>
    Promise.reject(
      new AxiosError('fail', 'ERR', config, null, {
        status,
        statusText: '',
        headers: {},
        config,
        data: { error },
      }),
    )
}

function makeInstance(adapter: AxiosAdapter) {
  return axios.create({
    baseURL: 'https://portal.bitrix24.com.br/rest/',
    params: { auth: 'velho' },
    adapter,
  })
}

describe('attachTokenRefresh', () => {
  it('renova uma vez em expired_token e repete com o token novo', async () => {
    const adapter = vi
      .fn<AxiosAdapter>()
      .mockImplementationOnce(bitrixError(401, 'expired_token'))
      .mockImplementationOnce(config =>
        Promise.resolve({
          data: { result: true },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }),
      )
    const refresh = vi
      .fn<(stale: string) => Promise<string>>()
      .mockResolvedValue('novo')
    const client = attachTokenRefresh(makeInstance(adapter), refresh)

    const response = await client.post('/crm.item.get', { id: 1 })

    expect(response.data).toEqual({ result: true })
    expect(refresh).toHaveBeenCalledWith('velho')
    const retried = adapter.mock.calls[1]![0]
    expect((retried.params as { auth: string }).auth).toBe('novo')
  })

  it('não entra em laço se o token novo também for recusado', async () => {
    const adapter = vi
      .fn<AxiosAdapter>()
      .mockImplementation(bitrixError(401, 'expired_token'))
    const refresh = vi
      .fn<(stale: string) => Promise<string>>()
      .mockResolvedValue('novo')
    const client = attachTokenRefresh(makeInstance(adapter), refresh)

    await expect(client.post('/crm.item.get', {})).rejects.toBeInstanceOf(
      AxiosError,
    )
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(adapter).toHaveBeenCalledTimes(2)
  })

  it('outros erros passam sem renovar', async () => {
    const adapter = vi
      .fn<AxiosAdapter>()
      .mockImplementation(bitrixError(400, 'ERROR_CORE'))
    const refresh = vi.fn<(stale: string) => Promise<string>>()
    const client = attachTokenRefresh(makeInstance(adapter), refresh)

    await expect(client.post('/crm.item.get', {})).rejects.toBeInstanceOf(
      AxiosError,
    )
    expect(refresh).not.toHaveBeenCalled()
  })

  it('falha na renovação propaga o erro do platform', async () => {
    const adapter = vi
      .fn<AxiosAdapter>()
      .mockImplementation(bitrixError(401, 'invalid_token'))
    const refresh = vi
      .fn<(stale: string) => Promise<string>>()
      .mockRejectedValue(new Error('platform fora'))
    const client = attachTokenRefresh(makeInstance(adapter), refresh)

    await expect(client.post('/crm.item.get', {})).rejects.toThrow(
      'platform fora',
    )
  })
})

describe('isExpiredTokenError', () => {
  it.each([
    [401, 'expired_token', true],
    [401, 'invalid_token', true],
    [401, 'NO_AUTH_FOUND', false],
    [400, 'expired_token', false],
  ])('%i %s -> %s', (status, error, expected) => {
    const err = new AxiosError('x', 'ERR', undefined, null, {
      status,
      statusText: '',
      headers: {},
      config: { headers: new axios.AxiosHeaders() },
      data: { error },
    })
    expect(isExpiredTokenError(err)).toBe(expected)
  })

  it('erro que não é do axios -> false', () => {
    expect(isExpiredTokenError(new Error('x'))).toBe(false)
  })
})
