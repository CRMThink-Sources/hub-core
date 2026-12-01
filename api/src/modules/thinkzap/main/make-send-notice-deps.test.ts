import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { WidgetOutboxRecord } from '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository'

const m = vi.hoisted(() => ({
  getInstance: vi.fn(),
  getInstanceByInstanceId: vi.fn(),
  getChannelPhone: vi.fn(),
  listTemplates: vi.fn(),
  warn: vi.fn(),
  resolveTemplateLine: vi.fn(),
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
vi.mock('@/modules/application/main/make-get-aplication-context', () => ({
  makeGetAplicationContext: vi.fn(() => ({})),
}))
vi.mock(
  '@/modules/thinkzap/application/helpers/resolve-template-context',
  () => ({ resolveTemplateLine: m.resolveTemplateLine }),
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
      subscriptionItemId: 'item-43',
      domainId: 'domain-1',
      appCode: 'thinkzap',
      templateName: 'boas_vindas',
      templateLanguage: 'pt_BR',
    } as WidgetOutboxRecord

    it('acha o ID do template no catálogo da WABA do item, por nome e idioma', async () => {
      m.resolveTemplateLine.mockResolvedValue({ wabaId: 'W-ITEM' })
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
      expect(m.resolveTemplateLine).toHaveBeenCalledWith(
        {
          subscriptionItemId: 'item-43',
          domainId: 'domain-1',
          appCode: 'thinkzap',
        },
        expect.anything(),
      )
      expect(m.listTemplates).toHaveBeenCalledWith('W-ITEM')
    })

    /**
     * Staging: a `Instance.wabaId` ficou com a conta antiga e o catálogo dela não tinha
     * o template enviado. A WABA tem de vir do item, que é o que o envio usa.
     */
    it('ignora a WABA gravada na instância e usa a do item', async () => {
      m.getInstance.mockResolvedValue({ ...official, wabaId: 'W-ANTIGA' })
      m.resolveTemplateLine.mockResolvedValue({ wabaId: 'W-ITEM' })
      m.listTemplates.mockResolvedValue({ data: [] })

      await makeRefreshSendCommentDeps().templateId(templateRow)

      expect(m.listTemplates).toHaveBeenCalledWith('W-ITEM')
      expect(m.listTemplates).not.toHaveBeenCalledWith('W-ANTIGA')
    })

    it('template fora do catálogo devolve vazio e avisa no log', async () => {
      m.resolveTemplateLine.mockResolvedValue({ wabaId: 'W-ITEM' })
      m.listTemplates.mockResolvedValue({ data: [] })

      await expect(
        makeRefreshSendCommentDeps().templateId(templateRow),
      ).resolves.toBe('')
      expect(m.warn).toHaveBeenCalledWith(
        expect.objectContaining({
          wabaId: 'W-ITEM',
          templateName: 'boas_vindas',
          templateLanguage: 'pt_BR',
          catalogSize: 0,
        }),
        expect.stringContaining('não encontrado no catálogo'),
      )
    })

    it('sem nome de template não consulta nada', async () => {
      await expect(makeRefreshSendCommentDeps().templateId(row)).resolves.toBe(
        '',
      )

      expect(m.resolveTemplateLine).not.toHaveBeenCalled()
      expect(m.listTemplates).not.toHaveBeenCalled()
    })

    it('linha sem WABA no item propaga o erro para o chamador registrar', async () => {
      m.resolveTemplateLine.mockRejectedValue(new Error('canal não conectado'))

      await expect(
        makeRefreshSendCommentDeps().templateId(templateRow),
      ).rejects.toThrow('canal não conectado')
      expect(m.listTemplates).not.toHaveBeenCalled()
    })
  })
})
