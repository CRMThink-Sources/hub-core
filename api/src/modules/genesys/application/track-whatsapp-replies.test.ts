import { describe, expect, it, vi } from 'vitest'
import { BitrixApiError } from '@/shared/infra/clients/bitrix-api.error'
import { replyText, trackWhatsappReplies } from './track-whatsapp-replies'
import type {
  WhatsappDispatch,
  WhatsappDispatchPatch,
  WhatsappDispatchRepository,
} from '../domain/repositories/whatsapp-dispatch.repository'
import type {
  GenesysMessage,
  GenesysMessagingConversation,
} from '../infra/clients/genesys.client'

const SENT_AT = new Date('2026-12-29T13:00:00.000Z')
const NOW = new Date('2026-12-29T14:00:00.000Z')

const DISPATCH: WhatsappDispatch = {
  id: 'd-1',
  appId: 'app-1',
  idempotencyKey: 'k',
  messageId: 'msg-1',
  conversationId: 'conv-1',
  responseId: 'resp-1',
  templateName: 'prospeccao_comercial',
  toAddress: '5548999990000',
  body: 'Olá, Maria',
  ownerTypeId: 3,
  ownerId: '42',
  bitrixUserId: '7',
  activityId: '900',
  status: 'read',
  errorMessage: null,
  attributesSavedAt: SENT_AT,
  attributes: {},
  replies: [],
  createdAt: SENT_AT,
}

type Participant = GenesysMessagingConversation['participants'][number]

function customer(
  messages: { id: string; at: string; status?: string }[],
  extra: Partial<Participant> = {},
): Participant {
  return {
    id: 'p-cust',
    purpose: 'customer',
    state: 'connected',
    messages: messages.map(m => ({
      messageId: m.id,
      messageStatus: m.status ?? 'received',
      messageTime: m.at,
    })),
    ...extra,
  }
}

const TEXTS: Record<string, GenesysMessage> = {
  'in-1': {
    id: 'in-1',
    direction: 'inbound',
    timestamp: '2026-12-29T13:10:00.000Z',
    normalizedMessage: { type: 'Text', text: 'Sim, tenho interesse' },
  },
  'in-2': {
    id: 'in-2',
    direction: 'inbound',
    timestamp: '2026-12-29T13:12:00.000Z',
    normalizedMessage: { type: 'Text', text: 'Pode me ligar?' },
  },
}

function setup(
  participants: Participant[],
  opts: { dispatch?: Partial<WhatsappDispatch>; next?: Date } = {},
) {
  let row: WhatsappDispatch = { ...DISPATCH, ...opts.dispatch }
  const dispatches: Pick<
    WhatsappDispatchRepository,
    'findById' | 'update' | 'findNextInConversation'
  > = {
    findById: vi.fn(() => Promise.resolve(row)),
    update: vi.fn((_id: string, patch: WhatsappDispatchPatch) => {
      row = { ...row, ...patch }
      return Promise.resolve(row)
    }),
    findNextInConversation: vi.fn(() =>
      Promise.resolve(opts.next ? { ...DISPATCH, createdAt: opts.next } : null),
    ),
  }
  const genesys = {
    getMessagingConversation: vi.fn(() =>
      Promise.resolve({ id: 'conv-1', participants }),
    ),
    getMessage: vi.fn((_conv: string, id: string) =>
      Promise.resolve(TEXTS[id] ?? null),
    ),
  }
  const bitrix = {
    callMethod: vi.fn(
      (_method: string, _params?: unknown): Promise<unknown> =>
        Promise.resolve({}),
    ),
  }

  return {
    deps: { genesys, bitrix, dispatches },
    row: () => row,
    genesys,
    bitrix,
  }
}

describe('trackWhatsappReplies', () => {
  it('grava as respostas e atualiza a atividade do card', async () => {
    const t = setup([
      { id: 'p-api', purpose: 'api', messages: [{ messageId: 'msg-1' }] },
      customer([
        { id: 'in-2', at: '2026-12-29T13:12:00.000Z' },
        { id: 'in-1', at: '2026-12-29T13:10:00.000Z' },
      ]),
    ])

    const outcome = await trackWhatsappReplies(t.deps, t.row(), NOW)

    expect(outcome.done).toBe(false)
    expect(outcome.dispatch.replies.map(r => r.text)).toEqual([
      'Sim, tenho interesse',
      'Pode me ligar?',
    ])
    const [method, params] = t.bitrix.callMethod.mock.calls[0]!
    expect(method).toBe('crm.activity.configurable.update')
    expect(JSON.stringify(params)).toContain('Respondido')
    expect(JSON.stringify(params)).toContain('Pode me ligar?')
  })

  // O status pode ter mudado depois que o job leu o disparo.
  it('monta o card com o status e a atividade atuais do banco', async () => {
    const t = setup(
      [customer([{ id: 'in-1', at: '2026-12-29T13:10:00.000Z' }])],
      { dispatch: { status: 'delivery-success', activityId: null } },
    )
    const stale = t.row()
    vi.spyOn(t.deps.dispatches, 'findById').mockResolvedValue({
      ...stale,
      status: 'read',
      activityId: '901',
    })

    await trackWhatsappReplies(t.deps, stale, NOW)

    const [, params] = t.bitrix.callMethod.mock.calls[0]!
    expect(params).toMatchObject({ id: '901' })
    expect(JSON.stringify(params)).toContain('Lido')
  })

  it('não busca de novo mensagem já gravada', async () => {
    const t = setup(
      [customer([{ id: 'in-1', at: '2026-12-29T13:10:00.000Z' }])],
      {
        dispatch: {
          replies: [
            { id: 'in-1', text: 'Sim', at: '2026-12-29T13:10:00.000Z' },
          ],
        },
      },
    )

    await trackWhatsappReplies(t.deps, t.row(), NOW)

    expect(t.genesys.getMessage).not.toHaveBeenCalled()
    expect(t.bitrix.callMethod).not.toHaveBeenCalled()
  })

  // Conversa reaproveitada: o que veio antes deste disparo era de outro.
  it('ignora mensagens de antes do disparo', async () => {
    const t = setup([
      customer([{ id: 'in-0', at: '2026-12-29T12:00:00.000Z' }]),
    ])

    await trackWhatsappReplies(t.deps, t.row(), NOW)

    expect(t.genesys.getMessage).not.toHaveBeenCalled()
  })

  it('com disparo novo na conversa, fica só com o que veio antes dele e encerra', async () => {
    const t = setup(
      [
        customer([
          { id: 'in-1', at: '2026-12-29T13:10:00.000Z' },
          { id: 'in-2', at: '2026-12-29T13:12:00.000Z' },
        ]),
      ],
      { next: new Date('2026-12-29T13:11:00.000Z') },
    )

    const outcome = await trackWhatsappReplies(t.deps, t.row(), NOW)

    expect(outcome.dispatch.replies.map(r => r.id)).toEqual(['in-1'])
    expect(outcome.done).toBe(true)
  })

  it('encerra quando a conversa do cliente terminou', async () => {
    const t = setup([
      customer([{ id: 'in-1', at: '2026-12-29T13:10:00.000Z' }], {
        state: 'disconnected',
        endTime: '2026-12-29T13:30:00.000Z',
      }),
    ])

    const outcome = await trackWhatsappReplies(t.deps, t.row(), NOW)

    expect(outcome.dispatch.replies).toHaveLength(1)
    expect(outcome.done).toBe(true)
  })

  // Falhando o card, a próxima rodada tem que achar as mensagens como novas.
  it('não grava no banco quando o card falha', async () => {
    const t = setup([
      customer([{ id: 'in-1', at: '2026-12-29T13:10:00.000Z' }]),
    ])
    t.bitrix.callMethod.mockRejectedValueOnce(new Error('QUERY_LIMIT_EXCEEDED'))

    await expect(trackWhatsappReplies(t.deps, t.row(), NOW)).rejects.toThrow()
    expect(t.row().replies).toEqual([])
  })

  it('sem atividade ainda, só grava (o status cria a atividade com elas)', async () => {
    const t = setup(
      [customer([{ id: 'in-1', at: '2026-12-29T13:10:00.000Z' }])],
      { dispatch: { activityId: null } },
    )

    const outcome = await trackWhatsappReplies(t.deps, t.row(), NOW)

    expect(outcome.dispatch.replies).toHaveLength(1)
    expect(t.bitrix.callMethod).not.toHaveBeenCalled()
  })

  it('não acompanha disparo que falhou nem passa de 7 dias', async () => {
    const failed = setup([], { dispatch: { status: 'delivery-failed' } })
    const old = setup([], {
      dispatch: { createdAt: new Date('2026-12-20T00:00:00.000Z') },
    })

    for (const t of [failed, old]) {
      const outcome = await trackWhatsappReplies(t.deps, t.row(), NOW)
      expect(outcome.done).toBe(true)
      expect(t.genesys.getMessagingConversation).not.toHaveBeenCalled()
    }
  })

  it('atividade apagada no CRM não impede gravar as respostas', async () => {
    const t = setup([
      customer([{ id: 'in-1', at: '2026-12-29T13:10:00.000Z' }]),
    ])
    t.bitrix.callMethod.mockRejectedValueOnce(
      new BitrixApiError(
        'crm.activity.configurable.update',
        'NOT_FOUND',
        undefined,
        'x',
      ),
    )

    const outcome = await trackWhatsappReplies(t.deps, t.row(), NOW)

    expect(outcome.dispatch.replies).toHaveLength(1)
  })

  // Encerrar com mensagem na fila perderia as que passaram do limite da rodada.
  it('não encerra enquanto sobra mensagem para buscar', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      id: `m-${i}`,
      at: new Date(SENT_AT.getTime() + (i + 1) * 1000).toISOString(),
    }))
    const t = setup([customer(many, { state: 'disconnected' })])
    t.genesys.getMessage.mockImplementation((_c: string, id: string) =>
      Promise.resolve({
        id,
        direction: 'inbound',
        timestamp: many.find(m => m.id === id)?.at,
        normalizedMessage: { text: id },
      }),
    )

    const first = await trackWhatsappReplies(t.deps, t.row(), NOW)
    expect(first.dispatch.replies).toHaveLength(20)
    expect(first.done).toBe(false)

    const second = await trackWhatsappReplies(t.deps, t.row(), NOW)
    expect(second.dispatch.replies).toHaveLength(25)
    expect(second.done).toBe(true)
  })

  it('com a lista cheia, não traz de volta as que já saíram', async () => {
    const stored = Array.from({ length: 50 }, (_, i) => ({
      id: `s-${i + 10}`,
      text: 'x',
      at: new Date(SENT_AT.getTime() + (i + 10) * 1000).toISOString(),
    }))
    const dropped = {
      id: 's-1',
      at: new Date(SENT_AT.getTime() + 1000).toISOString(),
    }
    const t = setup([customer([dropped])], { dispatch: { replies: stored } })

    await trackWhatsappReplies(t.deps, t.row(), NOW)

    expect(t.genesys.getMessage).not.toHaveBeenCalled()
  })

  it('encerra quando a conversa sumiu do Genesys', async () => {
    const t = setup([])
    t.genesys.getMessagingConversation.mockResolvedValueOnce(null as never)

    const outcome = await trackWhatsappReplies(t.deps, t.row(), NOW)

    expect(outcome.done).toBe(true)
  })
})

describe('replyText', () => {
  it('usa o texto normalizado', () => {
    expect(replyText({ id: '1', normalizedMessage: { text: '  Oi  ' } })).toBe(
      'Oi',
    )
  })

  it('resposta de botão do template', () => {
    expect(
      replyText({
        id: '1',
        normalizedMessage: {
          type: 'Structured',
          content: [
            {
              contentType: 'ButtonResponse',
              buttonResponse: { text: 'Quero saber mais' },
            },
          ],
        },
      }),
    ).toBe('Quero saber mais')
  })

  it('anexo vira rótulo, com a legenda quando houver', () => {
    expect(
      replyText({
        id: '1',
        normalizedMessage: {
          content: [
            {
              contentType: 'Attachment',
              attachment: { mediaType: 'Image', text: 'meu documento' },
            },
          ],
        },
      }),
    ).toBe('[imagem] meu documento')
    expect(
      replyText({
        id: '1',
        normalizedMessage: {
          content: [
            { contentType: 'Attachment', attachment: { mediaType: 'Audio' } },
          ],
        },
      }),
    ).toBe('[áudio]')
  })
})
