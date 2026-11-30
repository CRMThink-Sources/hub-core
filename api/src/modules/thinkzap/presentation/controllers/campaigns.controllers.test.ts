import { describe, expect, it, vi } from 'vitest'

vi.mock('@/config/env', () => ({
  env: {
    logLevel: 'silent',
    nodeEnv: 'test',
    lokiUrl: '',
    bitrix: { connector: { code: 'thinkzap' } },
  },
}))

import type { Request } from 'express'
import type {
  CampaignDetail,
  GetCampaign,
} from '@/modules/thinkzap/application/get-campaign'
import type {
  ListCampaignRecipients,
  ListCampaignRecipientsOutput,
} from '@/modules/thinkzap/application/list-campaign-recipients'
import type {
  ListCampaigns,
  ListCampaignsOutput,
} from '@/modules/thinkzap/application/list-campaigns'
import { CampaignNotFoundError } from '@/modules/thinkzap/domain/errors/campaign-not-found.error'
import {
  GetCampaignController,
  ListCampaignRecipientsController,
  ListCampaignsController,
} from './campaigns.controllers'

const NOW = new Date('2026-11-30T12:00:00.000Z')
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000)

const listOutput: ListCampaignsOutput = {
  items: [],
  total: 0,
  page: 1,
  limit: 20,
  retentionDays: 90,
  batchWindowMinutes: 30,
  lines: [],
}

const detailOutput = { id: 'batch-1' } as CampaignDetail

const recipientsOutput: ListCampaignRecipientsOutput = {
  items: [],
  total: 0,
  page: 1,
  limit: 20,
}

type Over = { admin?: boolean; domain?: string | null; app?: string | null }

const req = (
  query: Record<string, unknown> = {},
  params: Record<string, unknown> = {},
  over: Over = {},
) =>
  ({
    query,
    params,
    domainId: over.domain === null ? undefined : (over.domain ?? 'domain-1'),
    appId: over.app === null ? undefined : (over.app ?? 'crmthink.thinkzap'),
    thinkzapAccess: { canManageAccess: over.admin ?? true },
  }) as unknown as Request

function makeList() {
  const useCase = {
    execute: vi.fn<ListCampaigns['execute']>().mockResolvedValue(listOutput),
  }
  return {
    useCase,
    controller: new ListCampaignsController(useCase, () => NOW),
  }
}

function makeGet() {
  const useCase = {
    execute: vi.fn<GetCampaign['execute']>().mockResolvedValue(detailOutput),
  }
  return { useCase, controller: new GetCampaignController(useCase) }
}

function makeRecipients() {
  const useCase = {
    execute: vi
      .fn<ListCampaignRecipients['execute']>()
      .mockResolvedValue(recipientsOutput),
  }
  return {
    useCase,
    controller: new ListCampaignRecipientsController(useCase),
  }
}

describe('só o administrador', () => {
  it.each([
    ['lista', () => makeList()],
    ['detalhe', () => makeGet()],
    ['destinatários', () => makeRecipients()],
  ] as const)(
    '%s: quem não é administrador leva 403, sem consultar nada',
    async (_, make) => {
      const { controller, useCase } = make()

      const response = await controller.perform(
        req({}, { id: 'batch-1' }, { admin: false }),
      )

      expect(response.status).toBe(403)
      expect(useCase.execute).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['lista', () => makeList()],
    ['detalhe', () => makeGet()],
    ['destinatários', () => makeRecipients()],
  ] as const)('%s: sem instalação no token é 401', async (_, make) => {
    const { controller, useCase } = make()

    const response = await controller.perform(
      req({}, { id: 'batch-1' }, { domain: null }),
    )

    expect(response.status).toBe(401)
    expect(useCase.execute).not.toHaveBeenCalled()
  })
})

describe('ListCampaignsController', () => {
  it('devolve a saída do caso de uso em 200, com a instalação do token', async () => {
    const { controller, useCase } = makeList()

    const response = await controller.perform(req())

    expect(response).toEqual({ status: 200, result: listOutput })
    expect(useCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        domainId: 'domain-1',
        appCode: 'crmthink.thinkzap',
      }),
    )
  })

  it('domainId, appCode e remetente na URL não ampliam nada', async () => {
    const { controller, useCase } = makeList()

    await controller.perform(
      req({ domainId: 'domain-2', appCode: 'outro', senderId: '9' }),
    )

    expect(useCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        domainId: 'domain-1',
        appCode: 'crmthink.thinkzap',
      }),
    )
  })

  it.each([
    ['page', '0'],
    ['page', '1e308'],
    ['page', '10001'],
    ['page', 'abc'],
    ['limit', '101'],
    ['limit', '0'],
    ['limit', '-5'],
    ['from', 'ontem'],
    ['to', '2026-02-31'],
    ['from', '1'],
    ['to', '2026-11-20T10:00'],
  ])('%s=%s é 400 e não chama o caso de uso', async (key, value) => {
    const { controller, useCase } = makeList()

    const response = await controller.perform(req({ [key]: value }))

    expect(response.status).toBe(400)
    expect(useCase.execute).not.toHaveBeenCalled()
  })

  it('usa os últimos 30 dias quando não há período', async () => {
    const { controller, useCase } = makeList()

    await controller.perform(req())

    const { filters } = useCase.execute.mock.calls[0]![0]
    expect(filters.from).toEqual(daysAgo(30))
    expect(filters.to).toEqual(NOW)
  })

  it('período acima da retenção é limitado, não recusado', async () => {
    const { controller, useCase } = makeList()

    const response = await controller.perform(
      req({ from: daysAgo(200).toISOString() }),
    )

    expect(response.status).toBe(200)
    expect(useCase.execute.mock.calls[0]![0].filters.from).toEqual(daysAgo(90))
  })

  it('repassa linha, página e limite', async () => {
    const { controller, useCase } = makeList()

    await controller.perform(req({ line: '4821', page: '3', limit: '10' }))

    expect(useCase.execute.mock.calls[0]![0].filters).toMatchObject({
      subscriptionItemId: '4821',
      page: 3,
      limit: 10,
    })
  })
})

describe('GetCampaignController', () => {
  it('devolve o detalhe em 200, com a instalação do token', async () => {
    const { controller, useCase } = makeGet()

    const response = await controller.perform(req({}, { id: 'batch-1' }))

    expect(response).toEqual({ status: 200, result: detailOutput })
    expect(useCase.execute).toHaveBeenCalledWith({
      batchId: 'batch-1',
      domainId: 'domain-1',
      appCode: 'crmthink.thinkzap',
    })
  })

  it('campanha de outra instalação ou inexistente é 404', async () => {
    const { controller, useCase } = makeGet()
    useCase.execute.mockRejectedValue(new CampaignNotFoundError())

    const response = await controller.perform(req({}, { id: 'batch-de-outro' }))

    expect(response.status).toBe(404)
  })

  it.each([[''], ['x'.repeat(192)]])(
    'id inválido (%#) é 404 sem consultar o banco',
    async id => {
      const { controller, useCase } = makeGet()

      const response = await controller.perform(req({}, { id }))

      expect(response.status).toBe(404)
      expect(useCase.execute).not.toHaveBeenCalled()
    },
  )

  it('erro inesperado não é engolido como 404', async () => {
    const { controller, useCase } = makeGet()
    useCase.execute.mockRejectedValue(new Error('banco fora'))

    await expect(
      controller.perform(req({}, { id: 'batch-1' })),
    ).rejects.toThrow('banco fora')
  })
})

describe('ListCampaignRecipientsController', () => {
  it('devolve os destinatários em 200 com o filtro normalizado', async () => {
    const { controller, useCase } = makeRecipients()

    const response = await controller.perform(
      req(
        { status: 'failed', destination: '+55 (11) 9', page: '2', limit: '10' },
        { id: 'batch-1' },
      ),
    )

    expect(response).toEqual({ status: 200, result: recipientsOutput })
    expect(useCase.execute).toHaveBeenCalledWith({
      batchId: 'batch-1',
      domainId: 'domain-1',
      appCode: 'crmthink.thinkzap',
      filters: { status: 'FAILED', destination: '55119', page: 2, limit: 10 },
    })
  })

  it.each([['PARTIAL'], ['x'], ['sent;drop']])(
    'status %s é 400 e não chama o caso de uso',
    async status => {
      const { controller, useCase } = makeRecipients()

      const response = await controller.perform(
        req({ status }, { id: 'batch-1' }),
      )

      expect(response.status).toBe(400)
      expect(useCase.execute).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['page', '0'],
    ['page', '10001'],
    ['limit', '101'],
    ['limit', 'abc'],
  ])('%s=%s é 400', async (key, value) => {
    const { controller, useCase } = makeRecipients()

    const response = await controller.perform(
      req({ [key]: value }, { id: 'batch-1' }),
    )

    expect(response.status).toBe(400)
    expect(useCase.execute).not.toHaveBeenCalled()
  })

  it('lote de outra instalação ou inexistente é 404', async () => {
    const { controller, useCase } = makeRecipients()
    useCase.execute.mockRejectedValue(new CampaignNotFoundError())

    const response = await controller.perform(req({}, { id: 'batch-de-outro' }))

    expect(response.status).toBe(404)
  })

  it('id inválido é 404 sem consultar o banco', async () => {
    const { controller, useCase } = makeRecipients()

    const response = await controller.perform(req({}, { id: 'x'.repeat(192) }))

    expect(response.status).toBe(404)
    expect(useCase.execute).not.toHaveBeenCalled()
  })
})
