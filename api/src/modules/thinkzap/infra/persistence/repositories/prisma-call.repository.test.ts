import { beforeEach, describe, expect, it, vi } from 'vitest'

const { createMock, findFirstMock, updateManyMock } = vi.hoisted(() => ({
  createMock: vi.fn(),
  findFirstMock: vi.fn(),
  updateManyMock: vi.fn(),
}))

vi.mock('@/config/prisma.js', () => ({
  prisma: {
    thinkzapCall: {
      create: createMock,
      findFirst: findFirstMock,
      updateMany: updateManyMock,
    },
  },
}))

import { PrismaCallRepository } from './prisma-call.repository'

const inbound = {
  appId: 'app-1',
  subscriptionItemId: 'i1',
  zapiInstanceId: 'Z-1',
  zapiCallId: 'C-1',
  phone: '554399999999',
}

const duplicate = Object.assign(new Error('unique'), { code: 'P2002' })

describe('PrismaCallRepository', () => {
  const repo = new PrismaCallRepository()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('abre a chamada recebida uma vez', async () => {
    createMock.mockResolvedValue({ id: 'call-1' })

    await expect(repo.claimInbound(inbound)).resolves.toEqual({
      call: { id: 'call-1' },
      created: true,
    })
  })

  it('acha a chamada pela instância e o callId da operadora', async () => {
    findFirstMock.mockResolvedValueOnce({ id: 'call-1' })
    await expect(repo.findByZapiCallId('Z-1', 'C-1')).resolves.toEqual({
      id: 'call-1',
    })
    expect(findFirstMock).toHaveBeenCalledWith({
      where: { zapiInstanceId: 'Z-1', zapiCallId: 'C-1' },
    })

    findFirstMock.mockResolvedValueOnce(null)
    await expect(repo.findByZapiCallId('Z-1', 'C-9')).resolves.toBeNull()
  })

  it('evento repetido devolve a chamada existente', async () => {
    createMock.mockRejectedValue(duplicate)
    findFirstMock.mockResolvedValue({ id: 'call-1' })

    await expect(repo.claimInbound(inbound)).resolves.toEqual({
      call: { id: 'call-1' },
      created: false,
    })
    expect(findFirstMock).toHaveBeenCalledWith({
      where: { zapiInstanceId: 'Z-1', zapiCallId: 'C-1' },
    })
  })

  it('clique repetido é reconhecido pelo id da chamada no Bitrix', async () => {
    createMock.mockRejectedValue(duplicate)
    findFirstMock.mockResolvedValue({ id: 'call-2' })

    const { created } = await repo.claimOutbound({
      appId: 'app-1',
      subscriptionItemId: 'i1',
      zapiInstanceId: 'Z-1',
      phone: '554399999999',
      bitrixCallId: 'externalCall.1',
      bitrixUserId: '7',
    })

    expect(created).toBe(false)
    expect(findFirstMock).toHaveBeenCalledWith({
      where: { bitrixCallId: 'externalCall.1' },
    })
  })

  it('propaga erro que não é de duplicidade', async () => {
    createMock.mockRejectedValue(new Error('sem conexão'))

    await expect(repo.claimInbound(inbound)).rejects.toThrow('sem conexão')
  })

  it('só o primeiro encerramento é reivindicado', async () => {
    updateManyMock.mockResolvedValueOnce({ count: 1 })
    updateManyMock.mockResolvedValueOnce({ count: 0 })
    const at = new Date('2026-12-22T12:00:00Z')

    await expect(repo.claimFinish('call-1', at)).resolves.toBe(true)
    await expect(repo.claimFinish('call-1', at)).resolves.toBe(false)
    expect(updateManyMock.mock.calls[0]?.[0]).toMatchObject({
      where: { id: 'call-1', finishedAt: null },
    })
  })
})
