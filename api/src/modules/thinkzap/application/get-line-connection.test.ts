import { DEFAULT_CONNECTOR_SETTINGS } from '@/modules/thinkzap/domain/value-objects/connector-settings'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GetLineConnection,
  type LineConnectionReading,
} from './get-line-connection'
import { LineNotFoundError } from '@/modules/thinkzap/domain/errors/line-not-found.error'
import type { SubscriptionItem } from '@/modules/application/domain/entities/subscription-item'

const zapiItem: SubscriptionItem = {
  id: 'i1',
  name: 'Linha comercial',
  subscription: 'sub-1',
  status: 'active',
  settings: { ...DEFAULT_CONNECTOR_SETTINGS },
  vinculatedChannel: null,
  metadata: {
    provider: 'ZAPI',
    zApiInstanceId: 'Z-1',
    zApiInstanceToken: 'TOKEN-SECRETO',
  },
}

/** A leitura é discriminada por provider; o braço errado não tem os campos. */
const asZApi = (reading: LineConnectionReading) => {
  if (reading.provider !== 'ZAPI') {
    throw new Error(`esperava leitura Z-API, veio ${reading.provider}`)
  }
  return reading
}

const input = {
  subscriptionItemId: 'i1',
  domainId: 'domain-1',
  appCode: 'crmthink.thinkzap',
}

function makeSut(
  subscription: Record<string, unknown> = { status: 'active' },
  items: SubscriptionItem[] = [zapiItem],
) {
  const execute = vi.fn().mockResolvedValue({
    customer: { id: 'domain-1' },
    aplication: { id: 'installed-1', spaId: '42' },
    subscriptions: [{ id: 'sub-1', ...subscription, items }],
  })
  const getInstanceByInstanceId = vi.fn().mockResolvedValue(null)
  const getInstance = vi
    .fn()
    .mockResolvedValue({ connected: true, name: 'Instancia', token: 'tk' })
  const getPhoneData = vi.fn().mockResolvedValue({ phone: '5511999998888' })

  const disconnectExpiredLine = { schedule: vi.fn() }

  const getConnectionStatus = vi
    .fn()
    .mockResolvedValue({ connected: true, available: true })
  const getChannelPhone = vi.fn().mockResolvedValue('5585999999999')

  return {
    execute,
    getInstance,
    getPhoneData,
    disconnectExpiredLine,
    getConnectionStatus,
    getChannelPhone,
    sut: new GetLineConnection(
      { execute } as never,
      { getInstance, getPhoneData } as never,
      disconnectExpiredLine as never,
      { getConnectionStatus, getChannelPhone },
    ),
  }
}

describe('GetLineConnection', () => {
  let ctx: ReturnType<typeof makeSut>

  beforeEach(() => {
    vi.clearAllMocks()
    ctx = makeSut()
  })

  it('lê o estado da instância com a credencial resolvida do item', async () => {
    await ctx.sut.execute(input)

    expect(ctx.getInstance).toHaveBeenCalledWith('Z-1', 'TOKEN-SECRETO')
  })

  it('lê os dados do aparelho quando conectada', async () => {
    const reading = await ctx.sut.execute(input)

    expect(ctx.getPhoneData).toHaveBeenCalledWith('Z-1', 'TOKEN-SECRETO')
    expect(asZApi(reading).phone).toMatchObject({ phone: '5511999998888' })
  })

  it('NÃO lê os dados do aparelho quando desconectada', async () => {
    ctx.getInstance.mockResolvedValue({ connected: false, token: 'tk' })

    const reading = await ctx.sut.execute(input)

    expect(ctx.getPhoneData).not.toHaveBeenCalled()
    expect(asZApi(reading).phone).toBeNull()
  })

  it('degrada quando a leitura do aparelho devolve null', async () => {
    ctx.getPhoneData.mockResolvedValue(null)

    const reading = await ctx.sut.execute(input)

    expect(asZApi(reading).instance).toMatchObject({ connected: true })
    expect(asZApi(reading).phone).toBeNull()
  })

  it('propaga falha da leitura da instância em vez de dizer desconectada', async () => {
    ctx.getInstance.mockRejectedValue(new Error('Failed to get instance data'))

    await expect(ctx.sut.execute(input)).rejects.toThrow(
      'Failed to get instance data',
    )
  })

  it('propaga LineNotFoundError sem chamar a Z-API', async () => {
    await expect(
      ctx.sut.execute({ ...input, subscriptionItemId: 'de-outro' }),
    ).rejects.toBeInstanceOf(LineNotFoundError)
    expect(ctx.getInstance).not.toHaveBeenCalled()
  })

  it('funciona com linha não provisionada — a credencial vem do item', async () => {
    const reading = await ctx.sut.execute(input)

    expect(asZApi(reading).instance).toMatchObject({ connected: true })
  })

  /**
   * A leitura não recusa por bloqueio — devolve o estado — e é o primeiro caminho a
   * perceber a expiração para quem abriu a tela em vez de receber mensagem.
   */
  describe('desconexão na expiração', () => {
    const expired = {
      status: 'trialing',
      currentPeriodEnd: new Date('2020-01-01T00:00:00.000Z'),
    }

    it('agenda a desconexão e reporta o entitlement, sem recusar', async () => {
      const sut = makeSut(expired)

      const reading = await sut.sut.execute(input)

      expect(reading.entitlement).toBe('trial-expired')
      expect(sut.disconnectExpiredLine.schedule).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'i1' }),
        'trial-expired',
      )
    })

    /**
     * `schedule` é síncrono e devolve `void`, então a resposta não tem o que
     * esperar. É o que permite uma leitura tocar o provider sem pagar a latência.
     */
    it('não espera o disconnect para responder', async () => {
      const sut = makeSut(expired)
      let settled = false
      sut.disconnectExpiredLine.schedule.mockImplementation(() => {
        // Efeito que nunca termina: se a resposta o esperasse, o teste travaria.
        void new Promise(() => {}).then(() => {
          settled = true
        })
      })

      await sut.sut.execute(input)

      expect(settled).toBe(false)
    })

    it('não agenda nada para linha habilitada', async () => {
      await ctx.sut.execute(input)

      expect(ctx.disconnectExpiredLine.schedule).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'i1' }),
        'active',
      )
    })
  })

  /**
   * Linha oficial: a WABA do item é a âncora, e a derivação por agregado de WABA
   * fica no adapter — aqui só se mede qual fonte manda em cada estado.
   */
  describe('linha HubMessage', () => {
    const hubItem = (wabaId?: string): SubscriptionItem => ({
      ...zapiItem,
      name: 'Linha oficial',
      metadata: {
        provider: 'HUBMESSAGE',
        hubmessageChannelId: 'C-9',
        wabaId,
      },
    })

    const official = (
      wabaId?: string,
      subscription: Record<string, unknown> = { status: 'active' },
    ) => makeSut(subscription, [hubItem(wabaId)])

    it('responde desconectada sem consultar o provider quando não há WABA', async () => {
      const sut = official()

      const reading = await sut.sut.execute(input)

      expect(reading).toMatchObject({
        provider: 'HUBMESSAGE',
        connected: false,
        wabaId: null,
      })
      expect(reading).toMatchObject({ phone: null })
      expect(sut.getConnectionStatus).not.toHaveBeenCalled()
      expect(sut.getChannelPhone).not.toHaveBeenCalled()
      expect(sut.getInstance).not.toHaveBeenCalled()
    })

    it('devolve o número do canal lido no provider', async () => {
      const sut = official('W-9')

      const reading = await sut.sut.execute(input)

      expect(sut.getChannelPhone).toHaveBeenCalledWith({
        instanceId: 'C-9',
        channelId: 'C-9',
      })
      expect(reading).toMatchObject({ phone: '5585999999999' })
    })

    it('segue sem número quando o provider não o devolve', async () => {
      const sut = official('W-9')
      sut.getChannelPhone.mockResolvedValue(null)

      const reading = await sut.sut.execute(input)

      expect(reading).toMatchObject({
        connected: true,
        wabaId: 'W-9',
        phone: null,
      })
    })

    it('consulta o provider com a WABA do item', async () => {
      const sut = official('W-9')

      const reading = await sut.sut.execute(input)

      expect(sut.getConnectionStatus).toHaveBeenCalledWith({
        instanceId: 'C-9',
        channelId: 'C-9',
        wabaId: 'W-9',
      })
      expect(reading).toMatchObject({ connected: true, wabaId: 'W-9' })
    })

    it('reporta desconectada quando a WABA não tem canal conectado', async () => {
      const sut = official('W-9')
      sut.getConnectionStatus.mockResolvedValue({
        connected: false,
        available: true,
      })

      const reading = await sut.sut.execute(input)

      expect(reading).toMatchObject({ connected: false, wabaId: 'W-9' })
    })

    /**
     * Diferente do caminho Z-API de propósito: aqui existe fonte local — a WABA só é
     * gravada depois de uma conexão concluída — e dizer "desconectada" ofereceria um
     * embedded signup novo por causa de indisponibilidade nossa.
     */
    it('degrada para conectada quando a consulta ao provider não está disponível', async () => {
      const sut = official('W-9')
      sut.getConnectionStatus.mockResolvedValue({
        connected: false,
        available: false,
      })

      const reading = await sut.sut.execute(input)

      expect(reading).toMatchObject({ connected: true, wabaId: 'W-9' })
    })

    it('devolve o estado da linha bloqueada em vez de recusar', async () => {
      const sut = official('W-9', {
        status: 'trialing',
        currentPeriodEnd: new Date('2020-01-01T00:00:00.000Z'),
      })

      const reading = await sut.sut.execute(input)

      expect(reading).toMatchObject({
        provider: 'HUBMESSAGE',
        connected: true,
        entitlement: 'trial-expired',
      })
    })

    /** A desconexão na expiração é da Z-API; a HubMessage não tem esse caminho. */
    it('não agenda desconexão de expiração', async () => {
      const sut = official('W-9', {
        status: 'trialing',
        currentPeriodEnd: new Date('2020-01-01T00:00:00.000Z'),
      })

      await sut.sut.execute(input)

      expect(sut.disconnectExpiredLine.schedule).not.toHaveBeenCalled()
    })
  })
})
