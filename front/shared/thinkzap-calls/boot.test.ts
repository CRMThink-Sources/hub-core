import { describe, expect, it, vi } from 'vitest'
import { bootCalls, tokenProvider, type TabChannel } from './boot'

/** Um canal como o `BroadcastChannel`: entrega aos outros, nunca a quem enviou. */
function makeChannels() {
  const all: TabChannel[] = []
  return () => {
    const channel: TabChannel = {
      onmessage: null,
      postMessage(data) {
        for (const other of all) {
          if (other !== channel) other.onmessage?.({ data })
        }
      },
    }
    all.push(channel)
    return channel
  }
}

/** `navigator.locks`: um titular por vez; `release` é a aba fechando. */
function makeLocks() {
  const queue: (() => Promise<unknown>)[] = []
  let held = false
  const grant = () => {
    if (held) return
    const next = queue.shift()
    if (!next) return
    held = true
    void next()
  }
  return {
    request(_name: string, run: () => Promise<unknown>) {
      queue.push(run)
      grant()
      return Promise.resolve()
    },
    release() {
      held = false
      grant()
    },
  }
}

const line = { subscriptionItemId: 'i1', instanceId: 'Z-1', name: 'Comercial' }

function makeTab(
  shared: { channel: () => TabChannel; locks: ReturnType<typeof makeLocks> },
  lines = [line],
) {
  const controller = { cardEvent: vi.fn() }
  const lead = vi.fn().mockResolvedValue(controller)
  const execute = vi.fn()
  let emit: (name: string, data?: unknown) => void = () => {}
  const bindCard = vi.fn((listener: typeof emit) => {
    emit = listener
  })

  const boot = () =>
    bootCalls({
      fetchLines: () => Promise.resolve(lines),
      locks: shared.locks,
      channel: shared.channel(),
      bindCard,
      execute,
      lead,
    })

  return {
    boot,
    lead,
    execute,
    bindCard,
    controller,
    click: (name: string, data?: unknown) => emit(name, data),
  }
}

const shared = () => ({ channel: makeChannels(), locks: makeLocks() })

describe('bootCalls', () => {
  it('sai em silêncio, sem carregar nada, para quem não atende linha', async () => {
    const context = shared()
    const request = vi.spyOn(context.locks, 'request')
    const tab = makeTab(context, [])

    await tab.boot()

    expect(tab.bindCard).not.toHaveBeenCalled()
    expect(tab.lead).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  it('só uma aba conecta, e outra assume quando ela fecha', async () => {
    const context = shared()
    const first = makeTab(context)
    const second = makeTab(context)

    await first.boot()
    await second.boot()
    expect(first.lead).toHaveBeenCalledTimes(1)
    expect(second.lead).not.toHaveBeenCalled()

    context.locks.release()
    expect(second.lead).toHaveBeenCalledTimes(1)
  })

  it('o clique no cartão de outra aba chega à aba que conecta', async () => {
    const context = shared()
    const leader = makeTab(context)
    const follower = makeTab(context)
    await leader.boot()
    await follower.boot()

    follower.click('answerButtonClick')
    await Promise.resolve()

    expect(leader.controller.cardEvent).toHaveBeenCalledWith(
      'answerButtonClick',
      undefined,
    )
    expect(follower.controller.cardEvent).not.toHaveBeenCalled()
  })

  it('o comando do cartão vale também nas outras abas', async () => {
    const context = shared()
    const leader = makeTab(context)
    const follower = makeTab(context)
    await leader.boot()
    await follower.boot()
    const [, card] = leader.lead.mock.calls[0]

    card('CallCardClose', {})

    expect(leader.execute).toHaveBeenCalledWith('CallCardClose', {})
    expect(follower.execute).toHaveBeenCalledWith('CallCardClose', {})
  })
})

describe('situação da ligação', () => {
  it('a aba do cartão que abre depois recebe a última, só da líder', async () => {
    const context = shared()
    const leader = makeTab(context)
    const follower = makeTab(context)
    await leader.boot()
    await follower.boot()
    const report = leader.lead.mock.calls[0][2] as (status: unknown) => void
    report({ bitrixCallId: 'BX', kind: 'noConnection' })

    const tab = context.channel()
    const received = vi.fn()
    tab.onmessage = received
    tab.postMessage({ kind: 'status?' })

    expect(received.mock.calls).toEqual([
      [
        {
          data: {
            kind: 'status',
            status: { bitrixCallId: 'BX', kind: 'noConnection' },
          },
        },
      ],
    ])
    expect(follower.controller.cardEvent).not.toHaveBeenCalled()
  })
})

describe('tokenProvider', () => {
  it('pede um token novo a cada conexão', async () => {
    const fetchToken = vi
      .fn()
      .mockResolvedValueOnce('t1')
      .mockResolvedValueOnce('t2')
    const getToken = tokenProvider(fetchToken, 'i1')

    await expect(getToken()).resolves.toBe('t1')
    await expect(getToken()).resolves.toBe('t2')
    expect(fetchToken).toHaveBeenNthCalledWith(2, 'i1')
  })
})
