import { describe, expect, it, vi } from 'vitest'
import { genesysError } from '../errors/catalog'
import { enrichCallActivity } from './enrich-call-activity'
import type { CallActivityInput } from './register-call-activity'

const call: CallActivityInput = {
  ownerTypeId: 1,
  ownerId: 51440,
  conversationId: '870c859a-9e1b-4039-83a9-6a63aaf937d4',
  direction: 'Outbound',
  phone: '+5547920012905',
  remoteName: 'Mobile Number, Brazil',
  connectedTime: '2026-10-22T14:42:59.083Z',
  durationSeconds: 14,
}

const conversation = {
  id: call.conversationId,
  participants: [{ purpose: 'user', name: 'usuario teste' }],
}

const details = {
  participants: [
    {
      purpose: 'user',
      sessions: [{ metrics: [{ name: 'tTalk', value: 14415 }] }],
    },
  ],
}

type UpdateBody = {
  id: number
  fields: Record<string, unknown>
  layout: {
    body: {
      blocks: Record<
        string,
        { properties: { block: { properties: { value: string } } } }
      >
    }
  }
}

function deps(conv: unknown, det: unknown, recordings: unknown = []) {
  return {
    bitrix: { callMethod: vi.fn().mockResolvedValue({}) },
    genesys: {
      getConversation: vi.fn().mockResolvedValue(conv),
      getConversationDetails: vi.fn().mockResolvedValue(det),
      getRecordingMetadata:
        recordings instanceof Error
          ? vi.fn().mockRejectedValue(recordings)
          : vi.fn().mockResolvedValue(recordings),
    },
  }
}

describe('enrichCallActivity', () => {
  it('atualiza a mesma atividade com os blocos do resumo', async () => {
    const d = deps(conversation, details)

    const outcome = await enrichCallActivity(
      d,
      { activityId: 99, call },
      { force: false },
    )

    expect(outcome).toBe('updated')
    const [method, body] = d.bitrix.callMethod.mock.calls[0] as [
      string,
      UpdateBody,
    ]
    expect(method).toBe('crm.activity.configurable.update')
    expect(body.id).toBe(99)
    expect(body.fields).toEqual({ completed: true })
    expect(
      body.layout.body.blocks.agent?.properties.block.properties.value,
    ).toBe('usuario teste')
  })

  it('pede nova tentativa enquanto o analytics não respondeu', async () => {
    const d = deps(conversation, null)

    const outcome = await enrichCallActivity(
      d,
      { activityId: 99, call },
      { force: false },
    )

    expect(outcome).toBe('not_ready')
    expect(d.bitrix.callMethod).not.toHaveBeenCalled()
  })

  it('na última tentativa grava o que houver', async () => {
    const d = deps(conversation, null)

    const outcome = await enrichCallActivity(
      d,
      { activityId: 99, call },
      { force: true },
    )

    expect(outcome).toBe('updated')
  })

  it('troca "Gravação" por link pro player quando há gravação', async () => {
    const d = deps(conversation, details, [{ id: 'rec-1' }])

    await enrichCallActivity(d, { activityId: 99, call }, { force: false })

    const [, body] = d.bitrix.callMethod.mock.calls[0] as [string, UpdateBody]
    const recording = body.layout.body.blocks.recording as unknown as {
      properties: { block: { type: string; properties: { action: unknown } } }
    }
    expect(recording.properties.block.type).toBe('link')
    expect(recording.properties.block.properties.action).toMatchObject({
      type: 'openRestApp',
      actionParams: {
        route: '/widgets/genesys/gravacao',
        conversationId: call.conversationId,
      },
    })
  })

  it('sem permissão de gravação o card sai mesmo assim', async () => {
    const d = deps(
      conversation,
      details,
      genesysError('genesys.auth.missing_permission'),
    )

    const outcome = await enrichCallActivity(
      d,
      { activityId: 99, call },
      { force: false },
    )

    expect(outcome).toBe('updated')
  })

  it('desiste sem tocar no card quando a Genesys não conhece a conversa', async () => {
    const d = deps(null, null)

    const outcome = await enrichCallActivity(
      d,
      { activityId: 99, call },
      { force: true },
    )

    expect(outcome).toBe('unavailable')
    expect(d.bitrix.callMethod).not.toHaveBeenCalled()
  })
})
