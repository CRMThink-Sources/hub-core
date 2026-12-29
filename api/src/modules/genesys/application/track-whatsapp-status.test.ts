import { describe, expect, it, vi } from 'vitest'
import { trackWhatsappStatus } from './track-whatsapp-status'
import type {
  WhatsappDispatch,
  WhatsappDispatchPatch,
  WhatsappDispatchRepository,
} from '../domain/repositories/whatsapp-dispatch.repository'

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
  status: 'queued',
  errorMessage: null,
  attributesSavedAt: new Date(),
  attributes: { hsm_template: 'prospeccao_comercial' },
  replies: [],
  createdAt: new Date(),
}

function setup(status: string, dispatch: Partial<WhatsappDispatch> = {}) {
  let row: WhatsappDispatch = { ...DISPATCH, ...dispatch }
  const dispatches: WhatsappDispatchRepository = {
    findById: vi.fn(),
    findByIdempotencyKey: vi.fn(),
    create: vi.fn(),
    releaseFailedKey: vi.fn(),
    hasNewerInConversation: vi.fn(() => Promise.resolve(false)),
    findNextInConversation: vi.fn(() => Promise.resolve(null)),
    update: vi.fn((_id: string, patch: WhatsappDispatchPatch) => {
      row = { ...row, ...patch }
      return Promise.resolve(row)
    }),
  }
  const genesys = {
    getMessage: vi.fn(() => Promise.resolve({ id: 'msg-1', status })),
    getMessagingConversation: vi.fn(() =>
      Promise.resolve({
        id: 'conv-1',
        participants: [
          {
            id: 'p-api',
            purpose: 'api',
            messages: [
              {
                messageId: 'msg-1',
                messageStatus: 'delivery-failed',
                errorInfo: {
                  message:
                    '[GeneralError - template name (prospeccao_comercial) does not exist in pt_BR]',
                },
              },
            ],
          },
          { id: 'p-cust', purpose: 'customer' },
        ],
      }),
    ),
    patchParticipantAttributes: vi.fn(() => Promise.resolve()),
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

describe('trackWhatsappStatus', () => {
  it('atualiza a atividade quando o status muda', async () => {
    const t = setup('delivery-success')

    const outcome = await trackWhatsappStatus(t.deps, t.row())

    expect(outcome.dispatch.status).toBe('delivery-success')
    expect(outcome.final).toBe(false)
    expect(t.bitrix.callMethod).toHaveBeenCalledWith(
      'crm.activity.configurable.update',
      expect.objectContaining({ id: '900' }),
    )
  })

  it('mantém no card as respostas gravadas pelo outro job', async () => {
    const t = setup('read')
    vi.spyOn(t.deps.dispatches, 'findById').mockResolvedValue({
      ...t.row(),
      replies: [
        { id: 'in-1', text: 'Tenho interesse', at: '2026-12-29T13:10:00Z' },
      ],
    })

    await trackWhatsappStatus(t.deps, t.row())

    const params = t.bitrix.callMethod.mock.calls[0]?.[1]
    expect(JSON.stringify(params)).toContain('Tenho interesse')
  })

  // Gravar o status antes faria a nova tentativa achar que nada mudou.
  it('não grava o status quando o card não foi atualizado', async () => {
    const t = setup('read')
    t.bitrix.callMethod.mockRejectedValueOnce(new Error('QUERY_LIMIT_EXCEEDED'))

    await expect(trackWhatsappStatus(t.deps, t.row())).rejects.toThrow()
    expect(t.row().status).toBe('queued')

    const outcome = await trackWhatsappStatus(t.deps, t.row())
    expect(outcome.dispatch.status).toBe('read')
    expect(t.bitrix.callMethod).toHaveBeenCalledTimes(2)
  })

  // Lida como "sem atividade", a falha criaria uma segunda atividade no card.
  it('falha na busca da atividade não cria outra', async () => {
    const t = setup('sent', { activityId: null })
    t.bitrix.callMethod.mockImplementation((method: string) =>
      method === 'crm.activity.list'
        ? Promise.reject(new Error('timeout'))
        : Promise.resolve({}),
    )

    await expect(trackWhatsappStatus(t.deps, t.row())).rejects.toThrow()
    expect(t.bitrix.callMethod).not.toHaveBeenCalledWith(
      'crm.activity.configurable.add',
      expect.anything(),
    )
  })

  it('não toca no card quando nada mudou', async () => {
    const t = setup('queued')

    await trackWhatsappStatus(t.deps, t.row())

    expect(t.bitrix.callMethod).not.toHaveBeenCalled()
  })

  // O motivo não vem na mensagem: fica no participante `api`.
  it('busca o motivo da falha e encerra', async () => {
    const t = setup('delivery-failed')

    const outcome = await trackWhatsappStatus(t.deps, t.row())

    expect(outcome.final).toBe(true)
    expect(outcome.dispatch.errorMessage).toMatch(/does not exist in pt_BR/)
  })

  it('regrava os atributos que ficaram pendentes no envio', async () => {
    const t = setup('sent', { attributesSavedAt: null })

    const outcome = await trackWhatsappStatus(t.deps, t.row())

    expect(t.genesys.patchParticipantAttributes).toHaveBeenCalledWith(
      'conv-1',
      'p-cust',
      expect.objectContaining({ hsm_message_id: 'msg-1' }),
    )
    expect(outcome.dispatch.attributesSavedAt).toBeInstanceOf(Date)
    expect(outcome.pendingSideEffects).toBe(false)
  })

  it('não regrava atributos de disparo superado na mesma conversa', async () => {
    const t = setup('sent', { attributesSavedAt: null })
    vi.spyOn(t.deps.dispatches, 'hasNewerInConversation').mockResolvedValue(
      true,
    )

    const outcome = await trackWhatsappStatus(t.deps, t.row())

    expect(t.genesys.patchParticipantAttributes).not.toHaveBeenCalled()
    expect(outcome.pendingSideEffects).toBe(false)
  })

  it('reaproveita atividade já criada em vez de duplicar', async () => {
    const t = setup('sent', { activityId: null })
    t.bitrix.callMethod.mockImplementation((method: string) =>
      Promise.resolve(
        method === 'crm.activity.list' ? { result: [{ ID: '901' }] } : {},
      ),
    )

    const outcome = await trackWhatsappStatus(t.deps, t.row())

    expect(outcome.dispatch.activityId).toBe('901')
    expect(t.bitrix.callMethod.mock.calls.map(c => c[0])).not.toContain(
      'crm.activity.configurable.add',
    )
  })
})
