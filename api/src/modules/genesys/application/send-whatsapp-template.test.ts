import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/infra/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
  apiLogger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

import {
  sendWhatsappTemplate,
  type SendWhatsappTemplateDeps,
  type SendWhatsappTemplateInput,
} from './send-whatsapp-template'
import type { GenesysOrgConfig } from '../domain/repositories/genesys-org-config.repository'
import type {
  WhatsappDispatch,
  WhatsappDispatchInput,
  WhatsappDispatchPatch,
  WhatsappDispatchRepository,
} from '../domain/repositories/whatsapp-dispatch.repository'
import type { GenesysMessagingTemplate } from '../infra/clients/genesys.client'
import { AxiosError } from 'axios'
import { genesysError } from '../errors/catalog'

/** Igual ao que o client lança quando a chamada ao Genesys falha. */
function genesysFailure(status: number | undefined, url = '/agentless') {
  const axiosError = new AxiosError(
    'fail',
    status ? undefined : 'ECONNABORTED',
    {
      url,
    } as never,
  )
  if (status) axiosError.response = { status } as never
  return genesysError('genesys.api.request_failed', axiosError)
}

const CONFIG: GenesysOrgConfig = {
  appId: 'app-1',
  region: 'sae1.pure.cloud',
  pefAppName: null,
  clientId: 'client',
  clientSecret: 'secret',
  orgId: 'org',
  orgName: 'Leonora',
  inboundToken: 'tok',
  verifiedAt: null,
  whatsappIntegrationId: 'wa-1',
  whatsappIntegrationName: 'Comercial',
}

const TEMPLATE: GenesysMessagingTemplate = {
  id: 'resp-1',
  name: 'prospecção Comercial',
  responseType: 'MessagingTemplate',
  texts: [{ content: 'Olá, {{1}}! Sou {{2}}.' }],
  substitutions: [{ id: '1' }, { id: '2' }],
  messagingTemplate: {
    whatsApp: { name: 'prospeccao_comercial', language: 'pt_BR' },
  },
}

const INPUT: SendWhatsappTemplateInput = {
  idempotencyKey: '7d1c5f0e-6c2b-4c11-9a43-5b7f1b8e2a10',
  ownerTypeId: 3,
  ownerId: '42',
  phone: '(48) 99999-0000',
  responseId: 'resp-1',
  parameters: [
    { id: '1', value: 'Maria' },
    { id: '2', value: 'João' },
  ],
  campaign: 'prospeccao_dezembro',
  bitrixUserId: '7',
}

function makeRepo() {
  const rows = new Map<string, WhatsappDispatch>()

  const repo: WhatsappDispatchRepository = {
    findById: vi.fn((id: string) => Promise.resolve(rows.get(id) ?? null)),
    findByIdempotencyKey: vi.fn((_appId: string, key: string) =>
      Promise.resolve(
        [...rows.values()].find(r => r.idempotencyKey === key) ?? null,
      ),
    ),
    create: vi.fn((appId: string, input: WhatsappDispatchInput) => {
      const row: WhatsappDispatch = {
        ...input,
        id: `d-${rows.size + 1}`,
        appId,
        messageId: null,
        conversationId: null,
        activityId: null,
        status: 'pending',
        errorMessage: null,
        attributesSavedAt: null,
        replies: [],
        createdAt: new Date(),
      }
      rows.set(row.id, row)
      return Promise.resolve(row)
    }),
    update: vi.fn((id: string, patch: WhatsappDispatchPatch) => {
      const row: WhatsappDispatch = { ...rows.get(id)!, ...patch }
      rows.set(id, row)
      return Promise.resolve(row)
    }),
    hasNewerInConversation: vi.fn(() => Promise.resolve(false)),
    findNextInConversation: vi.fn(() => Promise.resolve(null)),
    releaseFailedKey: vi.fn((dispatch: WhatsappDispatch) => {
      const row = rows.get(dispatch.id)
      if (row?.status === 'send_failed') {
        rows.set(dispatch.id, {
          ...row,
          idempotencyKey: `${row.idempotencyKey}:failed:${row.id}`,
        })
      }
      return Promise.resolve()
    }),
  }

  return { repo, rows }
}

function makeDeps(overrides: Partial<SendWhatsappTemplateDeps> = {}) {
  const { repo, rows } = makeRepo()
  const genesys = {
    listMessagingTemplates: vi.fn(() => Promise.resolve([TEMPLATE])),
    sendTemplate: vi.fn(() =>
      Promise.resolve({ id: 'msg-1', conversationId: 'conv-1' }),
    ),
    getMessagingConversation: vi.fn(() =>
      Promise.resolve({
        id: 'conv-1',
        participants: [
          { id: 'p-api', purpose: 'api' },
          { id: 'p-cust', purpose: 'customer' },
        ],
      }),
    ),
    patchParticipantAttributes: vi.fn(() => Promise.resolve()),
  }
  const bitrix = {
    callMethod: vi.fn(() =>
      Promise.resolve({ result: { activity: { id: 900 } } }),
    ),
  }
  const enqueueStatus = vi.fn(() => Promise.resolve())

  const deps: SendWhatsappTemplateDeps = {
    config: CONFIG,
    genesys,
    bitrix,
    dispatches: repo,
    findDocument: () => Promise.resolve('11222333000181'),
    findUserName: () => Promise.resolve('João Silva'),
    enqueueStatus,
    ...overrides,
  }

  return { deps, genesys, bitrix, enqueueStatus, rows }
}

describe('sendWhatsappTemplate', () => {
  let ctx: ReturnType<typeof makeDeps>

  beforeEach(() => {
    ctx = makeDeps()
  })

  it('envia com telefone só em dígitos e bodyParameters', async () => {
    await sendWhatsappTemplate('app-1', ctx.deps, INPUT)

    expect(ctx.genesys.sendTemplate).toHaveBeenCalledWith({
      fromAddress: 'wa-1',
      toAddress: '5548999990000',
      responseId: 'resp-1',
      bodyParameters: [
        { id: '1', value: 'Maria' },
        { id: '2', value: 'João' },
      ],
    })
  })

  // A conversa é reaproveitada: chave omitida carregaria o valor do disparo anterior.
  it('grava o conjunto fixo de atributos no participante cliente', async () => {
    await sendWhatsappTemplate('app-1', ctx.deps, INPUT)

    expect(ctx.genesys.patchParticipantAttributes).toHaveBeenCalledWith(
      'conv-1',
      'p-cust',
      {
        hsm_message_id: 'msg-1',
        hsm_template: 'prospeccao_comercial',
        hsm_campanha: 'prospeccao_dezembro',
        hsm_cnpj: '11222333000181',
        hsm_responsavel: 'João Silva',
      },
    )
  })

  it('cria a atividade com o messageId como origem e agenda o status', async () => {
    const result = await sendWhatsappTemplate('app-1', ctx.deps, INPUT)

    const [method, params] = ctx.bitrix.callMethod.mock.calls[0] as unknown as [
      string,
      { fields: Record<string, unknown> },
    ]
    expect(method).toBe('crm.activity.configurable.add')
    expect(params.fields).toMatchObject({
      originatorId: 'GENESYS_WA',
      originId: 'msg-1',
    })
    expect(result).toMatchObject({
      messageId: 'msg-1',
      status: 'queued',
      activityId: '900',
    })
    expect(ctx.enqueueStatus).toHaveBeenCalledWith(result.dispatchId, {
      id: 'msg-1',
      conversationId: 'conv-1',
    })
  })

  it('não reenvia quando a mesma tentativa chega de novo', async () => {
    const first = await sendWhatsappTemplate('app-1', ctx.deps, INPUT)
    const second = await sendWhatsappTemplate('app-1', ctx.deps, INPUT)

    expect(ctx.genesys.sendTemplate).toHaveBeenCalledTimes(1)
    expect(second.dispatchId).toBe(first.dispatchId)
  })

  it('recusa variável vazia antes de chamar o Genesys', async () => {
    await expect(
      sendWhatsappTemplate('app-1', ctx.deps, {
        ...INPUT,
        parameters: [{ id: '1', value: 'Maria' }],
      }),
    ).rejects.toMatchObject({ errorCode: 'genesys.whatsapp.invalid_parameter' })

    expect(ctx.genesys.sendTemplate).not.toHaveBeenCalled()
  })

  it('recusa template que não está no Genesys', async () => {
    await expect(
      sendWhatsappTemplate('app-1', ctx.deps, { ...INPUT, responseId: 'x' }),
    ).rejects.toMatchObject({
      errorCode: 'genesys.whatsapp.template_not_found',
    })
  })

  it('exige número remetente configurado', async () => {
    const { deps } = makeDeps({
      config: { ...CONFIG, whatsappIntegrationId: null },
    })

    await expect(
      sendWhatsappTemplate('app-1', deps, INPUT),
    ).rejects.toMatchObject({ errorCode: 'genesys.whatsapp.not_configured' })
  })

  it('marca o disparo como falho quando o Genesys recusa', async () => {
    ctx.genesys.sendTemplate.mockRejectedValueOnce(new Error('400'))

    await expect(
      sendWhatsappTemplate('app-1', ctx.deps, INPUT),
    ).rejects.toThrow()

    expect([...ctx.rows.values()][0]).toMatchObject({ status: 'send_failed' })
  })

  // A recusa é resposta definitiva: o painel repete a chave e tem que reenviar.
  it('reenvia com a mesma chave depois de uma recusa do Genesys', async () => {
    ctx.genesys.sendTemplate.mockRejectedValueOnce(new Error('429'))
    await expect(
      sendWhatsappTemplate('app-1', ctx.deps, INPUT),
    ).rejects.toThrow()

    const result = await sendWhatsappTemplate('app-1', ctx.deps, INPUT)

    expect(ctx.genesys.sendTemplate).toHaveBeenCalledTimes(2)
    expect(result).toMatchObject({ status: 'queued', messageId: 'msg-1' })
    const statuses = [...ctx.rows.values()].map(r => r.status).sort()
    expect(statuses).toEqual(['queued', 'send_failed'])
  })

  // Reenviar aqui mandaria a mensagem duas vezes para o cliente.
  it('não marca como falho quando o banco falha depois do aceite', async () => {
    const update = vi.spyOn(ctx.deps.dispatches, 'update')
    update.mockRejectedValue(new Error('db down'))

    const result = await sendWhatsappTemplate('app-1', ctx.deps, INPUT)

    expect(result).toMatchObject({ status: 'queued', messageId: 'msg-1' })
    expect(
      update.mock.calls.some(([, patch]) => patch.status === 'send_failed'),
    ).toBe(false)
    expect(ctx.enqueueStatus).toHaveBeenCalled()
  })

  // A mensagem já saiu: falha posterior não pode virar erro para o usuário.
  it('devolve sucesso mesmo se atributos e atividade falharem', async () => {
    ctx.genesys.patchParticipantAttributes.mockRejectedValueOnce(new Error('x'))
    ctx.bitrix.callMethod.mockRejectedValueOnce(new Error('y'))

    const result = await sendWhatsappTemplate('app-1', ctx.deps, INPUT)

    expect(result).toMatchObject({ messageId: 'msg-1', activityId: null })
    expect([...ctx.rows.values()][0]?.attributesSavedAt).toBeNull()
    expect(ctx.enqueueStatus).toHaveBeenCalled()
  })

  // Sem resposta não dá para saber se saiu: a mesma chave não pode reenviar.
  it('timeout no envio vira send_unknown e não reenvia com a mesma chave', async () => {
    ctx.genesys.sendTemplate.mockRejectedValueOnce(genesysFailure(undefined))

    await expect(
      sendWhatsappTemplate('app-1', ctx.deps, INPUT),
    ).rejects.toMatchObject({ errorCode: 'genesys.whatsapp.send_unconfirmed' })
    const again = await sendWhatsappTemplate('app-1', ctx.deps, INPUT)

    expect(again.status).toBe('send_unknown')
    expect(ctx.genesys.sendTemplate).toHaveBeenCalledTimes(1)
  })

  it('5xx no envio vira send_unknown', async () => {
    ctx.genesys.sendTemplate.mockRejectedValueOnce(genesysFailure(503))

    await expect(
      sendWhatsappTemplate('app-1', ctx.deps, INPUT),
    ).rejects.toMatchObject({ errorCode: 'genesys.whatsapp.send_unconfirmed' })
    expect([...ctx.rows.values()][0]).toMatchObject({ status: 'send_unknown' })
  })

  it('4xx do Genesys é recusa: send_failed', async () => {
    ctx.genesys.sendTemplate.mockRejectedValueOnce(genesysFailure(400))

    await expect(
      sendWhatsappTemplate('app-1', ctx.deps, INPUT),
    ).rejects.toMatchObject({ errorCode: 'genesys.api.request_failed' })
    expect([...ctx.rows.values()][0]).toMatchObject({ status: 'send_failed' })
  })

  it('falha ao pegar o token não é envio incerto', async () => {
    ctx.genesys.sendTemplate.mockRejectedValueOnce(
      genesysFailure(503, 'https://login.sae1.pure.cloud/oauth/token'),
    )

    await expect(
      sendWhatsappTemplate('app-1', ctx.deps, INPUT),
    ).rejects.toMatchObject({ errorCode: 'genesys.api.request_failed' })
    expect([...ctx.rows.values()][0]).toMatchObject({ status: 'send_failed' })
  })

  it('pending antigo volta como send_unknown; recente segue pending', async () => {
    await ctx.deps.dispatches.create('app-1', {
      idempotencyKey: INPUT.idempotencyKey,
      responseId: 'resp-1',
      templateName: 'prospeccao_comercial',
      toAddress: '5548999990000',
      body: '',
      ownerTypeId: 3,
      ownerId: '42',
      bitrixUserId: '7',
      attributes: {},
    })
    const row = [...ctx.rows.values()][0]!

    expect((await sendWhatsappTemplate('app-1', ctx.deps, INPUT)).status).toBe(
      'pending',
    )

    ctx.rows.set(row.id, {
      ...row,
      createdAt: new Date(Date.now() - 5 * 60_000),
    })
    expect((await sendWhatsappTemplate('app-1', ctx.deps, INPUT)).status).toBe(
      'send_unknown',
    )
    expect(ctx.genesys.sendTemplate).not.toHaveBeenCalled()
  })
})
