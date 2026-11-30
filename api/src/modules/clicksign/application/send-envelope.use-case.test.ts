import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'
import type { ClickSignDocumentRepository } from '../domain/repositories/clicksign-document.repository'
import type { SignerSpec } from './build-signers'
import { FreeDocumentQuota, type QuotaLock } from './free-document-quota'
import {
  SendEnvelopeUseCase,
  type SendEnvelopeInput,
} from './send-envelope.use-case'

const clicksign = vi.hoisted(() => ({
  createEnvelope: vi.fn(),
  addSigner: vi.fn(),
  addDocument: vi.fn(),
  addRequirement: vi.fn(),
  activateEnvelope: vi.fn(),
  notify: vi.fn(),
}))
const signers = vi.hoisted(() => ({ buildSigners: vi.fn() }))
const http = vi.hoisted(() => ({ get: vi.fn(), isAxiosError: vi.fn() }))

vi.mock('../infra/clients/clicksign.client', () => ({
  ClicksignClient: class {
    createEnvelope = clicksign.createEnvelope
    addSigner = clicksign.addSigner
    addDocument = clicksign.addDocument
    addRequirement = clicksign.addRequirement
    activateEnvelope = clicksign.activateEnvelope
    notify = clicksign.notify
  },
}))
vi.mock('./build-signers', () => signers)
vi.mock('axios', () => ({ default: http }))
vi.mock('@/shared/infra/logger', () => ({
  apiLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

const NOW = new Date('2026-11-30T12:00:00Z')
const SIGNER: SignerSpec = {
  name: 'Ana',
  email: 'ana@test',
  hasDocumentation: false,
  refusable: false,
  group: 1,
  communicateBy: 'email',
  signAs: 'sign',
}

function makeRepo(used: number) {
  return {
    countSince: vi
      .fn<ClickSignDocumentRepository['countSince']>()
      .mockResolvedValue(used),
    reserve: vi
      .fn<ClickSignDocumentRepository['reserve']>()
      .mockResolvedValue('reserva-1'),
    confirm: vi
      .fn<ClickSignDocumentRepository['confirm']>()
      .mockResolvedValue(undefined),
    release: vi
      .fn<ClickSignDocumentRepository['release']>()
      .mockResolvedValue(undefined),
  }
}

const lock: QuotaLock = (_appId, fn) => fn()

function makeBitrix() {
  const callMethod = vi.fn((method: string) => {
    if (method === 'crm.deal.get') {
      return Promise.resolve({
        TITLE: 'Contrato',
        UF_FILE: { downloadUrl: '/download?id=1', name: 'contrato.pdf' },
      })
    }
    if (method === 'crm.activity.configurable.add') {
      return Promise.resolve({ activity: { id: 77 } })
    }
    return Promise.resolve({})
  })
  return { callMethod, bitrix: { callMethod } as unknown as BitrixRestClient }
}

function makeInput(
  bitrix: BitrixRestClient,
  premium: boolean,
): SendEnvelopeInput {
  return {
    appId: 'app-1',
    premium,
    settings: {
      fields: {
        tokens: [
          { name: 'Empresa', token: 'emp', ambiente: 'sandbox', lembrete: '3' },
        ],
      },
      verifySettings: null,
      contactSettings: null,
      dealSettings: null,
      groups: [{ id: 'g1', arquivo: 'UF_FILE', clicksign_id: 'UF_CS_ID' }],
    },
    props: {
      group: 'g1',
      empresa: 'emp',
      token: 'email',
      sequencia: 'N',
      refusable: 'N',
    },
    entity: 'deal',
    entityId: '10',
    domain: 'cliente.bitrix24.com.br',
    token: 'tok',
    bitrix,
  }
}

function comments(callMethod: ReturnType<typeof makeBitrix>['callMethod']) {
  return callMethod.mock.calls
    .filter(([method]) => method === 'crm.timeline.comment.add')
    .map(
      call =>
        (call as unknown as [string, { fields: { COMMENT: string } }])[1].fields
          .COMMENT,
    )
}

beforeEach(() => {
  vi.clearAllMocks()
  signers.buildSigners.mockResolvedValue([SIGNER])
  clicksign.createEnvelope.mockResolvedValue({ id: 'env-1' })
  clicksign.addSigner.mockResolvedValue({ id: 'signer-1' })
  clicksign.addDocument.mockResolvedValue({ id: 'doc-1' })
  clicksign.addRequirement.mockResolvedValue(undefined)
  clicksign.activateEnvelope.mockResolvedValue(undefined)
  clicksign.notify.mockResolvedValue(undefined)
  http.get.mockResolvedValue({ data: new ArrayBuffer(4) })
  http.isAxiosError.mockReturnValue(false)
})

function run(repo: ReturnType<typeof makeRepo>, premium = false) {
  const { callMethod, bitrix } = makeBitrix()
  const quota = new FreeDocumentQuota(repo, lock, 5, vi.fn(), () => NOW)
  const done = new SendEnvelopeUseCase(quota).execute(
    makeInput(bitrix, premium),
  )
  return { callMethod, done }
}

describe('SendEnvelopeUseCase — cota do plano gratuito', () => {
  it('abaixo do limite: envia, confirma as chaves e cria o card', async () => {
    const repo = makeRepo(4)
    const { callMethod, done } = run(repo)
    await done

    expect(repo.reserve).toHaveBeenCalledWith({
      appId: 'app-1',
      entity: 'deal',
      entityId: '10',
    })
    expect(clicksign.activateEnvelope).toHaveBeenCalledOnce()
    expect(repo.confirm).toHaveBeenCalledWith('reserva-1', {
      envelopeKey: 'env-1',
      documentKey: 'doc-1',
    })
    expect(repo.release).not.toHaveBeenCalled()
    expect(callMethod).toHaveBeenCalledWith(
      'crm.activity.configurable.add',
      expect.anything(),
    )
    expect(clicksign.notify).toHaveBeenCalledOnce()
    expect(comments(callMethod)).toEqual([])
  })

  it('no limite: não fala com a Clicksign e comenta no negócio', async () => {
    const repo = makeRepo(5)
    const { callMethod, done } = run(repo)
    await done

    expect(clicksign.createEnvelope).not.toHaveBeenCalled()
    expect(repo.reserve).not.toHaveBeenCalled()
    expect(comments(callMethod)).toEqual([
      '[Clicksign] Limite de 5 documentos por mês do plano gratuito atingido. Assine o plano para enviar mais documentos; o limite renova em 01/12/2026.',
    ])
  })

  it('assinante passa mesmo acima do limite, sem contar', async () => {
    const repo = makeRepo(500)
    const { done } = run(repo, true)
    await done

    expect(repo.countSince).not.toHaveBeenCalled()
    expect(clicksign.activateEnvelope).toHaveBeenCalledOnce()
    expect(repo.confirm).toHaveBeenCalledOnce()
  })

  it('sem signatário: não reserva cota', async () => {
    signers.buildSigners.mockResolvedValue([])
    const repo = makeRepo(0)
    const { done } = run(repo)
    await done

    expect(repo.reserve).not.toHaveBeenCalled()
    expect(clicksign.createEnvelope).not.toHaveBeenCalled()
  })

  it('falha ao criar o envelope devolve a cota', async () => {
    clicksign.createEnvelope.mockRejectedValue(new Error('500'))
    const repo = makeRepo(0)
    const { done } = run(repo)
    await done

    expect(repo.release).toHaveBeenCalledWith('reserva-1')
    expect(repo.confirm).not.toHaveBeenCalled()
  })

  it('falha ao baixar o arquivo devolve a cota', async () => {
    http.get.mockRejectedValue(new Error('timeout'))
    http.isAxiosError.mockReturnValue(true)
    const repo = makeRepo(0)
    const { callMethod, done } = run(repo)
    await done

    expect(repo.release).toHaveBeenCalledWith('reserva-1')
    expect(clicksign.addDocument).not.toHaveBeenCalled()
    expect(comments(callMethod)).toEqual([
      '[Clicksign] Não foi possível baixar o arquivo anexado',
    ])
  })

  it.each(['addSigner', 'addDocument', 'addRequirement', 'activateEnvelope'])(
    'falha em %s devolve a cota',
    async method => {
      clicksign[method as keyof typeof clicksign].mockRejectedValue(
        new Error('422'),
      )
      const repo = makeRepo(0)
      const { done } = run(repo)
      await done

      expect(repo.release).toHaveBeenCalledWith('reserva-1')
      expect(repo.confirm).not.toHaveBeenCalled()
      expect(clicksign.notify).not.toHaveBeenCalled()
    },
  )

  it('falha ao comentar o erro ainda devolve a cota', async () => {
    clicksign.activateEnvelope.mockRejectedValue(new Error('422'))
    const repo = makeRepo(0)
    const { callMethod, bitrix } = makeBitrix()
    callMethod.mockImplementation((method: string) =>
      method === 'crm.timeline.comment.add'
        ? Promise.reject(new Error('bitrix fora'))
        : method === 'crm.deal.get'
          ? Promise.resolve({
              TITLE: 'Contrato',
              UF_FILE: { downloadUrl: '/d', name: 'c.pdf' },
            })
          : Promise.resolve({}),
    )
    const quota = new FreeDocumentQuota(repo, lock, 5, vi.fn(), () => NOW)

    await expect(
      new SendEnvelopeUseCase(quota).execute(makeInput(bitrix, false)),
    ).rejects.toThrow('bitrix fora')
    expect(repo.release).toHaveBeenCalledWith('reserva-1')
  })

  it('falha ao confirmar as chaves não impede o card nem o aviso', async () => {
    const repo = makeRepo(0)
    repo.confirm.mockRejectedValue(new Error('banco fora'))
    const { callMethod, done } = run(repo)
    await done

    expect(callMethod).toHaveBeenCalledWith(
      'crm.activity.configurable.add',
      expect.anything(),
    )
    expect(clicksign.notify).toHaveBeenCalledOnce()
    expect(repo.release).not.toHaveBeenCalled()
  })

  it('falha ao devolver a cota não esconde o erro original', async () => {
    clicksign.activateEnvelope.mockRejectedValue(new Error('422'))
    const repo = makeRepo(0)
    repo.release.mockRejectedValue(new Error('banco fora'))
    const { callMethod, done } = run(repo)
    await expect(done).resolves.toBeUndefined()

    expect(comments(callMethod)).toHaveLength(1)
  })

  it('banco fora na reserva: envia mesmo assim, sem confirmar', async () => {
    const repo = makeRepo(0)
    repo.countSince.mockRejectedValue(new Error('banco fora'))
    const { done } = run(repo)
    await done

    expect(clicksign.activateEnvelope).toHaveBeenCalledOnce()
    expect(repo.confirm).not.toHaveBeenCalled()
  })
})
