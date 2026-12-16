import type { Request, Response } from 'express'
import { describe, expect, it, vi } from 'vitest'
import { RegisterCallActivityController } from './call-activity.controller'

vi.mock('../../main/make-genesys-deps', () => ({
  resolveAppId: () => Promise.resolve('app-1'),
}))

const body = {
  ownerTypeId: 3,
  ownerId: 10,
  conversationId: '6f1c2a5e-8f0a-4c4e-9a43-2f0f1d6f8b11',
  direction: 'Outbound',
  phone: '+5547991234567',
  remoteName: null,
  connectedTime: null,
  durationSeconds: 0,
}

/** Bitrix com latência: sem trava, os dois `list` veem vazio antes do `add`. */
function fakeBitrix() {
  const activities: string[] = []
  const tick = () => new Promise(resolve => setTimeout(resolve, 5))

  return {
    activities,
    callMethod: vi.fn(async (method: string) => {
      await tick()
      if (method === 'crm.activity.list') {
        return activities.map(id => ({ ID: id }))
      }
      const id = String(activities.length + 1)
      activities.push(id)
      return { activity: { id } }
    }),
  }
}

function inMemoryLock() {
  const tails = new Map<string, Promise<unknown>>()

  return <T>(key: string, fn: () => Promise<T>): Promise<T> => {
    const previous = tails.get(key) ?? Promise.resolve()
    const run = previous.then(fn, fn)
    tails.set(
      key,
      run.catch(() => undefined),
    )
    return run
  }
}

const req = () => ({ body }) as unknown as Request

const noConfig = { findByAppId: () => Promise.resolve(null) } as never

/** Usuário que vê o contato 10, com o telefone da ligação. */
const userBitrix = {
  callMethod: () => Promise.resolve({ PHONE: [{ VALUE: '(47) 99123-4567' }] }),
}

describe('RegisterCallActivityController', () => {
  it('dois disconnects simultâneos criam uma atividade só', async () => {
    const bitrix = fakeBitrix()
    const enqueue = vi.fn(() => Promise.resolve())
    const controller = new RegisterCallActivityController(
      bitrix,
      enqueue,
      inMemoryLock(),
      noConfig,
      userBitrix,
    )

    await Promise.all([
      controller.perform(req(), {} as Response),
      controller.perform(req(), {} as Response),
    ])

    expect(bitrix.activities).toHaveLength(1)
    expect(enqueue).toHaveBeenCalledTimes(1)
  })

  it('trava por app, card e conversa', async () => {
    const keys: string[] = []
    const controller = new RegisterCallActivityController(
      fakeBitrix(),
      () => Promise.resolve(),
      <T>(key: string, fn: () => Promise<T>) => {
        keys.push(key)
        return fn()
      },
      noConfig,
      userBitrix,
    )

    await controller.perform(req(), {} as Response)

    expect(keys).toEqual([`app-1:3:10:${body.conversationId}`])
  })

  // Ligação de outro cliente não pode ir para este card, nem abrir a gravação dele.
  it('recusa ligação cujo número não é do card', async () => {
    const bitrix = fakeBitrix()
    const controller = new RegisterCallActivityController(
      bitrix,
      () => Promise.resolve(),
      inMemoryLock(),
      noConfig,
      {
        callMethod: () =>
          Promise.resolve({ PHONE: [{ VALUE: '11 3333-0000' }] }),
      },
    )

    await expect(
      controller.perform(req(), {} as Response),
    ).rejects.toMatchObject({ errorCode: 'genesys.call.number_mismatch' })
    expect(bitrix.activities).toHaveLength(0)
  })

  it('recusa sem o token do usuário', async () => {
    const controller = new RegisterCallActivityController(
      fakeBitrix(),
      () => Promise.resolve(),
      inMemoryLock(),
      noConfig,
      null,
    )

    await expect(
      controller.perform(req(), {} as Response),
    ).rejects.toMatchObject({ errorCode: 'genesys.card.not_visible' })
  })
})
