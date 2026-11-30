import { describe, expect, it, vi } from 'vitest'
import type IORedis from 'ioredis'
import { RedisCampaignBatchStore } from './redis-campaign-batch-store'

function makeStore(evalResult: unknown) {
  const evalMock = vi.fn().mockResolvedValue(evalResult)
  const store = new RedisCampaignBatchStore({
    eval: evalMock,
  } as unknown as IORedis)
  return { store, evalMock }
}

describe('RedisCampaignBatchStore', () => {
  it('manda uma única chamada atômica com chave, candidato e prazo em segundos', async () => {
    const { store, evalMock } = makeStore('batch-1')

    await expect(store.claim('k', 'batch-1', 1800)).resolves.toBe('batch-1')

    expect(evalMock).toHaveBeenCalledTimes(1)
    const [script, numKeys, key, candidate, ttl] = evalMock.mock.calls[0]! as [
      string,
      number,
      string,
      string,
      string,
    ]
    expect(numKeys).toBe(1)
    expect([key, candidate, ttl]).toEqual(['k', 'batch-1', '1800'])
    // Renova o prazo de quem já existe e grava com prazo quem não existe.
    expect(script).toContain('expire')
    expect(script).toContain('"EX"')
  })

  it('devolve o lote que já existia, não o candidato', async () => {
    const { store } = makeStore('batch-existente')

    await expect(store.claim('k', 'batch-novo', 60)).resolves.toBe(
      'batch-existente',
    )
  })

  it('recusa resposta que não é texto', async () => {
    await expect(makeStore(null).store.claim('k', 'x', 60)).rejects.toThrow()
    await expect(makeStore('').store.claim('k', 'x', 60)).rejects.toThrow()
  })
})
