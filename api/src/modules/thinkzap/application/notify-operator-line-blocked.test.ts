import { describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/infra/logger', () => ({
  createWorkerSourceLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}))

import type { BitrixClient } from '@/shared/infra/clients/bitrix.client'
import { openChannelNotices } from '@/modules/thinkzap/domain/notices/open-channel-notices'
import { notifyOperatorLineBlocked } from './notify-operator-line-blocked'

const clientWith = (callMethod: ReturnType<typeof vi.fn>) =>
  ({ callMethod }) as unknown as BitrixClient

describe('notifyOperatorLineBlocked', () => {
  it('posta o aviso de ferramenta pausada como mensagem de sistema no chat', async () => {
    const callMethod = vi.fn().mockResolvedValue({ result: 321 })

    const outcome = await notifyOperatorLineBlocked(
      clientWith(callMethod),
      1958,
      '9500',
    )

    expect(outcome).toEqual({
      posted: true,
      method: 'imbot.message.add',
      bitrixMessageId: '321',
    })
    expect(callMethod).toHaveBeenCalledWith('imbot.message.add', {
      BOT_ID: 1958,
      DIALOG_ID: 'chat9500',
      MESSAGE: openChannelNotices('pt').lineBlocked,
      SYSTEM: 'Y',
    })
  })

  it('o texto diz que a ferramenta está pausada e manda o operador ao painel', () => {
    for (const locale of ['pt', 'en', 'es'] as const) {
      expect(openChannelNotices(locale).lineBlocked).not.toBe('')
    }
    expect(openChannelNotices('pt').lineBlocked).toContain(
      'temporariamente pausada',
    )
    expect(openChannelNotices('pt').lineBlocked).toContain('painel')
  })

  it('usa o idioma da instalação', async () => {
    const callMethod = vi.fn().mockResolvedValue({ result: 1 })

    await notifyOperatorLineBlocked(clientWith(callMethod), 1, '10', 'en')

    expect(callMethod).toHaveBeenCalledWith(
      'imbot.message.add',
      expect.objectContaining({
        MESSAGE: openChannelNotices('en').lineBlocked,
      }),
    )
  })

  it('quando o Bitrix recusa tudo, devolve o motivo e não lança', async () => {
    const callMethod = vi.fn().mockRejectedValue(new Error('CANCELED'))

    const outcome = await notifyOperatorLineBlocked(
      clientWith(callMethod),
      1,
      '10',
    )

    expect(outcome.posted).toBe(false)
  })
})
