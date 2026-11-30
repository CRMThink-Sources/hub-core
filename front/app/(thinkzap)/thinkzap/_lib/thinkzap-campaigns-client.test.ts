import { AxiosError } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import type { ThinkzapHttpClient } from '@/infra/client/axios-thinkzap'
import {
  getCampaign,
  listCampaignRecipients,
  listCampaigns,
} from './thinkzap-campaigns-client'

function httpError(status: number) {
  return new AxiosError('falhou', 'ERR', undefined, undefined, {
    status,
  } as never)
}

function clientWith(get: ThinkzapHttpClient['get']) {
  return { get } as unknown as ThinkzapHttpClient
}

describe('listCampaigns', () => {
  it('chama a rota com a query', async () => {
    const get = vi.fn().mockResolvedValue({ items: [] })
    const query = { from: 'a', to: 'b', line: '4821', page: 2 }

    await listCampaigns(clientWith(get), query)

    expect(get).toHaveBeenCalledWith('/thinkzap/campaigns', { params: query })
  })

  it('erro propaga (a tela mostra o estado de erro)', async () => {
    const get = vi.fn().mockRejectedValue(httpError(403))

    await expect(
      listCampaigns(clientWith(get), { from: 'a', to: 'b' }),
    ).rejects.toBeInstanceOf(AxiosError)
  })
})

describe('getCampaign', () => {
  it('devolve o detalhe encontrado e escapa o id', async () => {
    const get = vi.fn().mockResolvedValue({ id: 'a/b' })

    const result = await getCampaign(clientWith(get), 'a/b')

    expect(result).toEqual({ kind: 'found', detail: { id: 'a/b' } })
    expect(get).toHaveBeenCalledWith('/thinkzap/campaigns/a%2Fb')
  })

  it('404 vira not-found', async () => {
    const get = vi.fn().mockRejectedValue(httpError(404))

    expect(await getCampaign(clientWith(get), 'x')).toEqual({
      kind: 'not-found',
    })
  })

  it.each([401, 403, 500])(
    '%s propaga em vez de virar not-found',
    async status => {
      const get = vi.fn().mockRejectedValue(httpError(status))

      await expect(getCampaign(clientWith(get), 'x')).rejects.toBeInstanceOf(
        AxiosError,
      )
    },
  )
})

describe('listCampaignRecipients', () => {
  it('chama a rota do lote com o filtro e escapa o id', async () => {
    const get = vi.fn().mockResolvedValue({ items: [], total: 0 })

    const result = await listCampaignRecipients(clientWith(get), 'a/b', {
      status: 'FAILED',
      page: 2,
    })

    expect(result).toEqual({
      kind: 'found',
      page: { items: [], total: 0 },
    })
    expect(get).toHaveBeenCalledWith('/thinkzap/campaigns/a%2Fb/recipients', {
      params: { status: 'FAILED', page: 2 },
    })
  })

  it('404 vira not-found e os demais erros propagam', async () => {
    const notFound = vi.fn().mockRejectedValue(httpError(404))
    const broken = vi.fn().mockRejectedValue(httpError(500))

    expect(await listCampaignRecipients(clientWith(notFound), 'x', {})).toEqual(
      {
        kind: 'not-found',
      },
    )
    await expect(
      listCampaignRecipients(clientWith(broken), 'x', {}),
    ).rejects.toBeInstanceOf(AxiosError)
  })
})
