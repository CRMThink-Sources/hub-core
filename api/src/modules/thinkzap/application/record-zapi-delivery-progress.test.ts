import { describe, expect, it, vi } from 'vitest'
import type { PrismaWidgetOutboxRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository'
import {
  recordZApiDeliveryProgress,
  zApiMomentOf,
  zApiProgressKindOf,
} from './record-zapi-delivery-progress'

const NOW = new Date('2026-11-30T18:10:00.000Z')

type Row = { id: string; origin: string; smsMessageId: string | null }

function setup(
  row: Row | null = {
    id: 'row-1',
    origin: 'WIDGET',
    smsMessageId: null,
  },
) {
  const findByProviderMessageId = vi
    .fn<PrismaWidgetOutboxRepository['findByProviderMessageId']>()
    .mockResolvedValue(row as never)
  const markDelivered = vi
    .fn<PrismaWidgetOutboxRepository['markDelivered']>()
    .mockResolvedValue(true)
  const markRead = vi
    .fn<PrismaWidgetOutboxRepository['markRead']>()
    .mockResolvedValue(true)
  const publish = vi.fn<(id: string) => Promise<void>>().mockResolvedValue()
  const run = (status: string | undefined, moment?: number) =>
    recordZApiDeliveryProgress(
      { instanceId: 'Z-1', providerMessageId: 'm-1', status, moment },
      {
        outbox: { findByProviderMessageId, markDelivered, markRead },
        publish,
        now: () => NOW,
      },
    )
  return { run, findByProviderMessageId, markDelivered, markRead, publish }
}

describe('zApiProgressKindOf', () => {
  it('mapeia RECEIVED, READ e PLAYED; ignora o resto', () => {
    expect(zApiProgressKindOf('RECEIVED')).toBe('delivered')
    expect(zApiProgressKindOf('READ')).toBe('read')
    expect(zApiProgressKindOf('PLAYED')).toBe('read')
    expect(zApiProgressKindOf('SENT')).toBeNull()
    expect(zApiProgressKindOf('READ_BY_ME')).toBeNull()
    expect(zApiProgressKindOf(undefined)).toBeNull()
  })
})

describe('zApiMomentOf', () => {
  it('aceita milissegundos e segundos', () => {
    const ms = Date.parse('2026-11-30T18:05:00.000Z')
    expect(zApiMomentOf(ms, NOW)?.getTime()).toBe(ms)
    expect(zApiMomentOf(ms / 1000, NOW)?.getTime()).toBe(ms)
  })

  it('valor absurdo ou ausente vira null', () => {
    expect(zApiMomentOf(0, NOW)).toBeNull()
    expect(zApiMomentOf(undefined, NOW)).toBeNull()
    expect(zApiMomentOf(Number.NaN, NOW)).toBeNull()
    expect(zApiMomentOf(NOW.getTime() + 10 * 86_400_000, NOW)).toBeNull()
  })
})

describe('recordZApiDeliveryProgress', () => {
  it('RECEIVED grava a entrega com o horário do evento e publica o aviso', async () => {
    const t = setup()
    const at = Date.parse('2026-11-30T18:02:30.000Z')

    await expect(t.run('RECEIVED', at)).resolves.toBe('recorded')

    expect(t.markDelivered).toHaveBeenCalledWith('row-1', new Date(at))
    expect(t.markRead).not.toHaveBeenCalled()
    expect(t.publish).toHaveBeenCalledWith('row-1')
  })

  it('READ grava a leitura e também a entrega que faltava', async () => {
    const t = setup()

    await expect(t.run('READ')).resolves.toBe('recorded')

    expect(t.markRead).toHaveBeenCalledWith('row-1', NOW)
    expect(t.markDelivered).toHaveBeenCalledWith('row-1', NOW)
    expect(t.publish).toHaveBeenCalledTimes(1)
  })

  it('repetição do webhook devolve duplicate e ainda publica (recupera aviso perdido)', async () => {
    const t = setup()
    t.markDelivered.mockResolvedValue(false)

    await expect(t.run('RECEIVED')).resolves.toBe('duplicate')

    expect(t.publish).toHaveBeenCalledWith('row-1')
  })

  it('campanha grava o horário mas não publica aviso', async () => {
    const t = setup({ id: 'row-c', origin: 'WIDGET', smsMessageId: 'sms-1' })

    await expect(t.run('RECEIVED')).resolves.toBe('recorded-campaign')

    expect(t.markDelivered).toHaveBeenCalledWith('row-c', NOW)
    expect(t.publish).not.toHaveBeenCalled()
  })

  it('envio fora dos rastreados (ex.: resposta do operador) não grava', async () => {
    const t = setup({ id: 'row-x', origin: 'OPERATOR', smsMessageId: null })

    await expect(t.run('RECEIVED')).resolves.toBe('untracked')

    expect(t.markDelivered).not.toHaveBeenCalled()
    expect(t.publish).not.toHaveBeenCalled()
  })

  it('status sem efeito não consulta o banco', async () => {
    const t = setup()

    await expect(t.run('SENT')).resolves.toBe('ignored')

    expect(t.findByProviderMessageId).not.toHaveBeenCalled()
  })

  it('mensagem ainda fora do outbox devolve row-missing, sem gravar', async () => {
    const t = setup(null)

    await expect(t.run('RECEIVED')).resolves.toBe('row-missing')

    expect(t.markDelivered).not.toHaveBeenCalled()
    expect(t.publish).not.toHaveBeenCalled()
  })
})
