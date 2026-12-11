import { describe, expect, it, vi } from 'vitest'
import type { BitrixClient } from '@/shared/infra/clients/bitrix.client'
import { BitrixMessageReactionAdapter } from './bitrix-message-reaction.adapter'

/**
 * `callMethod` é genérico (`<T>(…) => Promise<T>`), e um `vi.fn` tipado com o contrato
 * inteiro não aceita um corpo fixo. O mock recebe só o que o adapter usa (método e
 * parâmetros) e devolve o corpo que o Bitrix devolveria.
 */
function setup(respond: () => Promise<unknown>) {
  const callMethod = vi.fn(
    (_method: string, _params: Record<string, unknown>) => respond(),
  )
  const adapter = new BitrixMessageReactionAdapter({
    callMethod,
  } as unknown as BitrixClient)

  return { adapter, callMethod }
}

const params = { botId: 7, bitrixMessageId: '900', reaction: 'like' }

describe('BitrixMessageReactionAdapter', () => {
  it('aplica a reação com o método de adicionar e o id da mensagem como inteiro', async () => {
    const { adapter, callMethod } = setup(() =>
      Promise.resolve({ result: true }),
    )

    const outcome = await adapter.add(params)

    expect(outcome).toEqual({ ok: true })
    expect(callMethod).toHaveBeenCalledWith(
      'imbot.v2.Chat.Message.Reaction.add',
      { botId: 7, messageId: 900, reaction: 'like' },
    )
  })

  it('remove a reação com o método de apagar', async () => {
    const { adapter, callMethod } = setup(() =>
      Promise.resolve({ result: true }),
    )

    const outcome = await adapter.remove(params)

    expect(outcome).toEqual({ ok: true })
    expect(callMethod).toHaveBeenCalledWith(
      'imbot.v2.Chat.Message.Reaction.delete',
      { botId: 7, messageId: 900, reaction: 'like' },
    )
  })

  it('aceita o formato com `result.result`', async () => {
    const { adapter } = setup(() =>
      Promise.resolve({ result: { result: true } }),
    )

    expect(await adapter.add(params)).toEqual({ ok: true })
  })

  it('trata HTTP 200 com `error` no corpo como recusa, com o motivo do Bitrix', async () => {
    const body = {
      error: 'CANCELED',
      error_description: 'Você não pode reagir a esta mensagem.',
    }
    const { adapter } = setup(() => Promise.resolve(body))

    const outcome = await adapter.add(params)

    expect(outcome).toEqual({
      ok: false,
      reason: 'Você não pode reagir a esta mensagem.',
      bitrixResponse: body,
    })
  })

  it('usa o código do erro quando não há descrição', async () => {
    const { adapter } = setup(() => Promise.resolve({ error: 'BOT_ID_ERROR' }))

    const outcome = await adapter.add(params)

    expect(outcome).toMatchObject({ ok: false, reason: 'BOT_ID_ERROR' })
  })

  it('trata `result: false` como recusa', async () => {
    const { adapter } = setup(() => Promise.resolve({ result: false }))

    const outcome = await adapter.add(params)

    expect(outcome.ok).toBe(false)
  })

  it('trata resposta vazia como recusa', async () => {
    const { adapter } = setup(() => Promise.resolve(undefined))

    const outcome = await adapter.add(params)

    expect(outcome.ok).toBe(false)
  })

  it('recusa id de mensagem não numérico sem chamar o Bitrix', async () => {
    const { adapter, callMethod } = setup(() => Promise.resolve({}))

    const outcome = await adapter.add({ ...params, bitrixMessageId: 'abc' })

    expect(outcome).toMatchObject({ ok: false })
    expect(callMethod).not.toHaveBeenCalled()
  })

  it('deixa a falha de transporte subir como exceção', async () => {
    const { adapter } = setup(() =>
      Promise.reject(new Error('Bitrix error: 502')),
    )

    await expect(adapter.add(params)).rejects.toThrow('Bitrix error: 502')
  })
})
