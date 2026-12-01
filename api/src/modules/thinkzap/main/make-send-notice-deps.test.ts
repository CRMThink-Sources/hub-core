import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { WidgetOutboxRecord } from '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository'

const m = vi.hoisted(() => ({
  getInstance: vi.fn(),
  getInstanceByInstanceId: vi.fn(),
  getChannelPhone: vi.fn(),
  listTemplates: vi.fn(),
  warn: vi.fn(),
}))

vi.mock('@/config/env', () => ({
  env: {
    zApi: { partnerToken: 'p', clientToken: 'c' },
    hubMessage: { baseUrl: 'https://hub', secretKey: 's', webhookUrl: 'w' },
  },
}))
vi.mock(
  '@/modules/thinkzap/infra/persistence/repositories/prisma-instance.repository',
  () => ({
    PrismaInstanceRepository: class {
      getInstance = m.getInstance
      getInstanceByInstanceId = m.getInstanceByInstanceId
    },
  }),
)
vi.mock('@/modules/thinkzap/infra/clients/z-api.client', () => ({
  ZApiClient: class {},
}))
vi.mock('@/modules/thinkzap/infra/clients/hubmessage.client', () => ({
  HubMessageClient: class {
    listTemplates = m.listTemplates
  },
}))
vi.mock(
  '@/modules/thinkzap/infra/providers/hubmessage-connector-provider',
  () => ({
    HubMessageConnectorProvider: class {
      getChannelPhone = m.getChannelPhone
    },
  }),
)
vi.mock('@/shared/infra/logger', () => ({
  apiLogger: { warn: m.warn },
}))
vi.mock('@/modules/thinkzap/application/open-send-notice', () => ({
  openSendNotice: vi.fn(),
}))
vi.mock('@/modules/thinkzap/application/publish-send-state', () => ({
  publishSendState: vi.fn(),
}))
vi.mock(
  '@/modules/thinkzap/infra/persistence/repositories/prisma-send-notice.repository',
  () => ({ PrismaSendNoticeRepository: class {} }),
)
vi.mock(
  '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository',
  () => ({ PrismaWidgetOutboxRepository: class {} }),
)
vi.mock('@/modules/thinkzap/main/make-installation-locale', () => ({
  makeInstallationLocaleRepository: vi.fn(),
}))
vi.mock('@/modules/thinkzap/main/make-timeline-notifier', () => ({
  makeTimelineNotifier: vi.fn(),
}))
vi.mock('@/queue/thinkzap-send-notices.queue', () => ({
  enqueueSendNotice: vi.fn(),
}))
vi.mock(
  '@/shared/infra/persistence/repositories/prisma-domain.repository',
  () => ({ PrismaDomainRepository: class {} }),
)
vi.mock('@/shared/main/make-bitrix-client', () => ({
  makeBitrixClientByDomainAndAppCoode: vi.fn(),
}))

import { makeRefreshSendCommentDeps } from './make-send-notice-deps'

const row = { instanceId: 'instance-pk-1' } as WidgetOutboxRecord

describe('número da linha no comentário de envio', () => {
  beforeEach(() => vi.clearAllMocks())

  /** `instance_id` do outbox é a chave primária de `Instance`, não o id do provider. */
  it('acha a instância pela chave primária da row', async () => {
    m.getInstance.mockResolvedValue({
      instanceId: 'C-9',
      zApiToken: null,
      channelId: null,
    })

    await makeRefreshSendCommentDeps().fromPhone(row)

    expect(m.getInstance).toHaveBeenCalledWith('instance-pk-1')
    expect(m.getInstanceByInstanceId).not.toHaveBeenCalled()
  })

  it('instância não encontrada devolve número vazio', async () => {
    m.getInstance.mockResolvedValue(null)

    await expect(makeRefreshSendCommentDeps().fromPhone(row)).resolves.toBe('')
  })

  describe('linha oficial', () => {
    const official = {
      instanceId: 'C-9',
      zApiToken: null,
      channelId: 'C-9',
      phoneNumber: null,
      wabaId: 'W-9',
    }

    it('usa o número do canal lido na HubMessage', async () => {
      m.getInstance.mockResolvedValue(official)
      m.getChannelPhone.mockResolvedValue('5585999999999')

      await expect(makeRefreshSendCommentDeps().fromPhone(row)).resolves.toBe(
        '5585999999999',
      )
      expect(m.getChannelPhone).toHaveBeenCalledWith({
        instanceId: 'C-9',
        channelId: 'C-9',
      })
    })

    it('sem número no canal, cai no rótulo do conector', async () => {
      m.getInstance.mockResolvedValue(official)
      m.getChannelPhone.mockResolvedValue(null)

      await expect(makeRefreshSendCommentDeps().fromPhone(row)).resolves.toBe(
        'WhatsApp Oficial (C-9)',
      )
    })

    const templateRow = {
      ...row,
      templateName: 'boas_vindas',
      templateLanguage: 'pt_BR',
    } as WidgetOutboxRecord

    it('acha o ID do template no catálogo da WABA, por nome e idioma', async () => {
      m.getInstance.mockResolvedValue(official)
      m.listTemplates.mockResolvedValue({
        data: [
          { id: '111', name: 'boas_vindas', language: 'en_US' },
          { id: '222', name: 'boas_vindas', language: 'pt_BR' },
          { id: '333', name: 'outro', language: 'pt_BR' },
        ],
      })

      await expect(
        makeRefreshSendCommentDeps().templateId(templateRow),
      ).resolves.toBe('222')
      expect(m.listTemplates).toHaveBeenCalledWith('W-9')
    })

    it('template fora do catálogo devolve vazio', async () => {
      m.getInstance.mockResolvedValue(official)
      m.listTemplates.mockResolvedValue({ data: [] })

      await expect(
        makeRefreshSendCommentDeps().templateId(templateRow),
      ).resolves.toBe('')
      expect(m.warn).toHaveBeenCalledWith(
        expect.objectContaining({
          templateName: 'boas_vindas',
          templateLanguage: 'pt_BR',
          catalogSize: 0,
        }),
        expect.stringContaining('não encontrado no catálogo'),
      )
    })

    it('sem nome de template, sem WABA ou sem instância não consulta o catálogo', async () => {
      const deps = makeRefreshSendCommentDeps()

      await expect(deps.templateId(row)).resolves.toBe('')

      m.getInstance.mockResolvedValueOnce({ ...official, wabaId: null })
      await expect(deps.templateId(templateRow)).resolves.toBe('')

      m.getInstance.mockResolvedValueOnce(null)
      await expect(deps.templateId(templateRow)).resolves.toBe('')

      expect(m.listTemplates).not.toHaveBeenCalled()
    })
  })
})
