import { describe, expect, it, vi } from 'vitest'
import type { ClickSignDocumentRepository } from '../domain/repositories/clicksign-document.repository'
import {
  FreeDocumentQuota,
  monthWindow,
  type QuotaLock,
} from './free-document-quota'
import { freeQuotaExceededMessage } from './send-envelope.use-case'

function makeRepo(used: number) {
  return {
    countSince: vi
      .fn<ClickSignDocumentRepository['countSince']>()
      .mockResolvedValue(used),
    reserve: vi
      .fn<ClickSignDocumentRepository['reserve']>()
      .mockResolvedValue('reserva-1'),
    confirm: vi.fn<ClickSignDocumentRepository['confirm']>(),
    release: vi.fn<ClickSignDocumentRepository['release']>(),
  }
}

const passThroughLock = <T>(_appId: string, fn: () => Promise<T>) => fn()

const onError = vi.fn()
const NOW = new Date('2026-11-30T12:00:00Z')
const DOC = { appId: 'app-1', entity: 'DEAL', entityId: '10' }

describe('monthWindow', () => {
  it('usa o mês de Brasília', () => {
    expect(monthWindow(NOW)).toEqual({
      start: new Date('2026-11-01T03:00:00Z'),
      end: new Date('2026-12-01T03:00:00Z'),
    })
  })

  it('01/12 às 02:00 UTC ainda é novembro em Brasília', () => {
    expect(monthWindow(new Date('2026-12-01T02:00:00Z')).start).toEqual(
      new Date('2026-11-01T03:00:00Z'),
    )
  })

  it('dezembro vira para janeiro do ano seguinte', () => {
    expect(monthWindow(new Date('2026-12-15T12:00:00Z')).end).toEqual(
      new Date('2027-01-01T03:00:00Z'),
    )
  })
})

describe('FreeDocumentQuota', () => {
  it('reserva abaixo do limite', async () => {
    const repo = makeRepo(4)
    const quota = new FreeDocumentQuota(
      repo,
      passThroughLock,
      5,
      onError,
      () => NOW,
    )

    const result = await quota.reserve({ ...DOC, limited: true })

    expect(result).toEqual({ ok: true, id: 'reserva-1' })
    expect(repo.countSince).toHaveBeenCalledWith(
      'app-1',
      new Date('2026-11-01T03:00:00Z'),
    )
    expect(repo.reserve).toHaveBeenCalledWith(DOC)
  })

  it('bloqueia no limite sem reservar', async () => {
    const repo = makeRepo(5)
    const quota = new FreeDocumentQuota(
      repo,
      passThroughLock,
      5,
      onError,
      () => NOW,
    )

    const result = await quota.reserve({ ...DOC, limited: true })

    expect(result).toEqual({
      ok: false,
      usage: {
        used: 5,
        limit: 5,
        resetsAt: new Date('2026-12-01T03:00:00Z'),
      },
    })
    expect(repo.reserve).not.toHaveBeenCalled()
  })

  it('assinante registra sem contar nem travar', async () => {
    const repo = makeRepo(50)
    let locked = 0
    const lock: QuotaLock = (appId, fn) => {
      locked++
      return passThroughLock(appId, fn)
    }
    const quota = new FreeDocumentQuota(repo, lock, 5, onError, () => NOW)

    const result = await quota.reserve({ ...DOC, limited: false })

    expect(result).toEqual({ ok: true, id: 'reserva-1' })
    expect(repo.countSince).not.toHaveBeenCalled()
    expect(locked).toBe(0)
  })

  it('conta e reserva dentro do lock da instalação', async () => {
    const repo = makeRepo(0)
    const order: string[] = []
    const lock: QuotaLock = async (appId, fn) => {
      order.push(`lock:${appId}`)
      const result = await fn()
      order.push('unlock')
      return result
    }
    repo.countSince.mockImplementation(() => {
      order.push('count')
      return Promise.resolve(0)
    })
    repo.reserve.mockImplementation(() => {
      order.push('reserve')
      return Promise.resolve('reserva-1')
    })
    const quota = new FreeDocumentQuota(repo, lock, 5, onError, () => NOW)

    await quota.reserve({ ...DOC, limited: true })

    expect(order).toEqual(['lock:app-1', 'count', 'reserve', 'unlock'])
  })
  it('falha ao contar libera o envio sem reserva', async () => {
    const repo = makeRepo(0)
    repo.countSince.mockRejectedValue(new Error('banco fora'))
    const errors = vi.fn()
    const quota = new FreeDocumentQuota(
      repo,
      passThroughLock,
      5,
      errors,
      () => NOW,
    )

    const result = await quota.reserve({ ...DOC, limited: true })

    expect(result).toEqual({ ok: true, id: null })
    expect(errors).toHaveBeenCalledOnce()
    await quota.confirm(null, { envelopeKey: 'e', documentKey: 'd' })
    await quota.release(null)
    expect(repo.confirm).not.toHaveBeenCalled()
    expect(repo.release).not.toHaveBeenCalled()
  })
})

describe('FreeDocumentQuota — falha ao soltar o lock', () => {
  it('mantém o id da reserva já gravada', async () => {
    const repo = makeRepo(0)
    const errors = vi.fn()
    const lock: QuotaLock = async (_appId, fn) => {
      await fn()
      throw new Error('redis caiu ao soltar o lock')
    }
    const quota = new FreeDocumentQuota(repo, lock, 5, errors, () => NOW)

    const result = await quota.reserve({ ...DOC, limited: true })

    expect(result).toEqual({ ok: true, id: 'reserva-1' })
    expect(errors).toHaveBeenCalledOnce()
    await quota.release('reserva-1')
    expect(repo.release).toHaveBeenCalledWith('reserva-1')
  })
})

describe('freeQuotaExceededMessage', () => {
  it('informa o limite e o dia em que renova no horário de Brasília', () => {
    expect(freeQuotaExceededMessage(5, new Date('2026-12-01T03:00:00Z'))).toBe(
      'Limite de 5 documentos por mês do plano gratuito atingido. Assine o plano para enviar mais documentos; o limite renova em 01/12/2026.',
    )
  })
})
