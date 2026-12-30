import { describe, expect, it, vi } from 'vitest'
import { createPendingClicks } from './pending-clicks'

const click = { subscriptionItemId: 'i1', bitrixCallId: 'BX', phone: '+55' }

function makeSut() {
  let time = 1000
  const pending = createPendingClicks(() => time)
  pending.remember('a:7', click, time)
  const emit = vi.fn()
  return {
    pending,
    emit,
    after: (ms: number) => {
      time += ms
      pending.redeliver('a:7', emit)
    },
  }
}

describe('cliques sem confirmação', () => {
  it('reentrega a quem conecta dentro de 15 s', () => {
    const { emit, after } = makeSut()

    after(15_000)

    expect(emit.mock.calls).toEqual([['call:start', click]])
  })

  it('depois disso só avisa, uma vez, para não discar tarde', () => {
    const { emit, after } = makeSut()

    after(15_001)
    after(1)

    expect(emit.mock.calls).toEqual([['call:expired', click]])
  })

  it('clique confirmado não volta', () => {
    const { pending, emit, after } = makeSut()

    pending.received('a:7', 'BX')
    after(1)

    expect(emit).not.toHaveBeenCalled()
  })

  it('confirmação de outra ligação ou de outro usuário não apaga', () => {
    const { pending, emit, after } = makeSut()

    pending.received('a:7', 'OUTRA')
    pending.received('a:8', 'BX')
    after(1)

    expect(emit).toHaveBeenCalledTimes(1)
  })

  it('clique velho é esquecido sem aviso', () => {
    const { emit, after } = makeSut()

    after(120_001)

    expect(emit).not.toHaveBeenCalled()
  })
})
