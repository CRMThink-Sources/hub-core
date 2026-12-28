import { describe, expect, it, vi } from 'vitest'
import {
  buildCallActivity,
  formatDuration,
  GENESYS_CALL_ORIGINATOR,
  isGenericRemoteName,
  registerCallActivity,
  type CallActivityInput,
} from './register-call-activity'
import { GENESYS_ACTIVITY_TYPE_ID } from './ensure-genesys-activity-type'

const base: CallActivityInput = {
  ownerTypeId: 2,
  ownerId: 10,
  conversationId: 'cae2711e-6ad2-47e2-96fb-433ba02350a0',
  direction: 'Outbound',
  phone: '+5547920012905',
  remoteName: 'Mobile Number, Brazil',
  connectedTime: '2026-10-22T13:28:13.845Z',
  durationSeconds: 13,
}

function portal(existing: { ID: string }[] = []) {
  return {
    callMethod: vi.fn().mockImplementation((method: string) => {
      if (method === 'crm.activity.list') return Promise.resolve(existing)
      return Promise.resolve({ activity: { id: 77 } })
    }),
  }
}

describe('buildCallActivity', () => {
  it('usa o tipo do conector e o conversationId como origem', () => {
    const fields = buildCallActivity(base).fields as Record<string, unknown>

    expect(fields).toMatchObject({
      typeId: GENESYS_ACTIVITY_TYPE_ID,
      completed: true,
      originatorId: GENESYS_CALL_ORIGINATOR,
      originId: base.conversationId,
    })
  })

  it('envia logo do enum do Bitrix conforme a direção', () => {
    const logoOf = (input: CallActivityInput) =>
      (buildCallActivity(input).layout as { body: { logo: { code: string } } })
        .body.logo.code

    expect(logoOf(base)).toBe('call-outgoing')
    expect(logoOf({ ...base, direction: 'Inbound' })).toBe('call-incoming')
  })

  it('marca não atendida e omite duração quando nunca conectou', () => {
    const layout = buildCallActivity({ ...base, connectedTime: null })
      .layout as {
      header: { tags: { status: { type: string } } }
      body: { blocks: Record<string, unknown> }
    }

    expect(layout.header.tags.status.type).toBe('failure')
    expect(layout.body.blocks.duration).toBeUndefined()
  })
})

describe('registerCallActivity', () => {
  it('não duplica quando a conversa já tem atividade', async () => {
    const client = portal([{ ID: '5' }])

    const result = await registerCallActivity(client, base)

    expect(result).toEqual({ activityId: '5', created: false })
    expect(client.callMethod).not.toHaveBeenCalledWith(
      'crm.activity.configurable.add',
      expect.anything(),
    )
  })

  it('cria quando não existe', async () => {
    const result = await registerCallActivity(portal(), base)

    expect(result).toEqual({ activityId: 77, created: true })
  })

  it('lê o id dentro do envelope `result` do BitrixClient', async () => {
    const client = {
      callMethod: vi
        .fn()
        .mockImplementation((method: string) =>
          Promise.resolve(
            method === 'crm.activity.list'
              ? { result: [] }
              : { result: { activity: { id: 81 } }, time: {} },
          ),
        ),
    }

    const result = await registerCallActivity(client, base)

    expect(result).toEqual({ activityId: 81, created: true })
  })
})

describe('buildCallActivity com resumo da Genesys', () => {
  it('troca a duração do softphone pelos tempos medidos e adiciona agente e qualidade', () => {
    const blocks = (
      buildCallActivity(base, {
        agentName: 'usuario teste',
        queueName: null,
        dialingMs: 19090,
        talkMs: 14415,
        handleMs: 33981,
        endedBy: 'customer',
        mos: 4.41,
        recorded: false,
        wrapup: null,
      }).layout as { body: { blocks: Record<string, unknown> } }
    ).body.blocks

    const value = (key: string) =>
      (
        blocks[key] as {
          properties: { block: { properties: { value: string } } }
        }
      ).properties.block.properties.value

    expect(blocks.duration).toBeUndefined()
    expect(blocks.queue).toBeUndefined()
    expect(value('agent')).toBe('usuario teste')
    expect(value('dialing')).toBe('19s')
    expect(value('talk')).toBe('14s')
    expect(value('handle')).toBe('34s')
    expect(value('endedBy')).toBe('Cliente')
    expect(value('quality')).toBe('Boa (MOS 4,4)')
    expect(value('recording')).toBe('Não gravada')
  })
})

describe('isGenericRemoteName', () => {
  it('reconhece o rótulo de tipo de linha e o número repetido', () => {
    expect(isGenericRemoteName('Mobile Number, Brazil', null)).toBe(true)
    expect(isGenericRemoteName('Landline Number, Brazil', null)).toBe(true)
    expect(isGenericRemoteName('+55 47 92001-2905', '+5547920012905')).toBe(
      true,
    )
  })

  it('mantém nome de verdade', () => {
    expect(isGenericRemoteName('Maria Souza', '+5547920012905')).toBe(false)
  })
})

describe('formatDuration', () => {
  it('formata segundos e minutos', () => {
    expect(formatDuration(13)).toBe('13s')
    expect(formatDuration(125)).toBe('2min 5s')
  })
})
