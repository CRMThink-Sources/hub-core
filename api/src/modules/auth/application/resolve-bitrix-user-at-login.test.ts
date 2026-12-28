import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BitrixUserUnavailableError,
  resolveBitrixUserAtLogin,
} from './resolve-bitrix-user-at-login'

const { callMethod } = vi.hoisted(() => ({
  callMethod: vi.fn<(method: string) => Promise<unknown>>(),
}))

vi.mock('@/shared/infra/clients/bitrix-rest.client', () => ({
  BitrixRestClient: class {
    callMethod = callMethod
  },
}))

/** Lista = uma resposta por chamada, na ordem; a última se repete. */
function respond(answers: Record<string, unknown>) {
  const calls: Record<string, number> = {}
  callMethod.mockImplementation((method: string) => {
    const n = (calls[method] = (calls[method] ?? 0) + 1)
    const planned = answers[method]
    const answer: unknown = Array.isArray(planned)
      ? (planned as unknown[])[Math.min(n, planned.length) - 1]
      : planned
    return answer instanceof Error
      ? Promise.reject(answer)
      : Promise.resolve(answer)
  })
}

const profileCalls = () =>
  callMethod.mock.calls.filter(([method]) => method === 'profile').length

const params = {
  domain: 'acme.bitrix24.com.br',
  accessToken: 'token',
  bitrixUserEmailFallback: 'iframe@acme.com',
  bitrixDepartmentIdsFallback: ['3'],
}

const PROFILE = { ID: '7', ADMIN: false, NAME: 'Maria', LAST_NAME: 'Souza' }

describe('resolveBitrixUserAtLogin', () => {
  beforeEach(() => {
    callMethod.mockReset()
  })

  it('usa id, nome e admin do profile', async () => {
    respond({
      profile: { ...PROFILE, ADMIN: true },
      'user.current': { EMAIL: 'maria@acme.com', UF_DEPARTMENT: [1, 5] },
    })

    const user = await resolveBitrixUserAtLogin(params)

    expect(user).toEqual({
      bitrixUserId: '7',
      displayName: 'Maria Souza',
      email: 'maria@acme.com',
      isBitrixAdmin: true,
      bitrixDepartmentIds: ['1', '5'],
    })
  })

  it('não é admin quando o profile nega', async () => {
    respond({ profile: PROFILE, 'user.current': {} })

    const user = await resolveBitrixUserAtLogin(params)

    expect(user.isBitrixAdmin).toBe(false)
  })

  // Portal sem escopo `user`: o login não pode depender do user.current.
  it('entra sem user.current, com e-mail e departamentos do iframe', async () => {
    respond({
      profile: PROFILE,
      'user.current': new Error('insufficient_scope'),
    })

    const user = await resolveBitrixUserAtLogin(params)

    expect(user.bitrixUserId).toBe('7')
    expect(user.email).toBe('iframe@acme.com')
    expect(user.bitrixDepartmentIds).toEqual(['3'])
  })

  it('tenta o profile de novo quando a primeira chamada falha', async () => {
    respond({
      profile: [new Error('QUERY_LIMIT_EXCEEDED'), { ...PROFILE, ADMIN: true }],
      'user.current': {},
    })

    const user = await resolveBitrixUserAtLogin(params)

    expect(user.isBitrixAdmin).toBe(true)
    expect(profileCalls()).toBe(2)
  })

  // O id do iframe é declarado pelo cliente: sem confirmação, sem sessão.
  it('falha o login quando o profile falha duas vezes', async () => {
    respond({ profile: new Error('network'), 'user.current': {} })

    await expect(resolveBitrixUserAtLogin(params)).rejects.toBeInstanceOf(
      BitrixUserUnavailableError,
    )
    expect(profileCalls()).toBe(2)
  })

  it('aceita ADMIN no formato "Y"', async () => {
    respond({ profile: { ...PROFILE, ADMIN: 'Y' }, 'user.current': {} })

    const user = await resolveBitrixUserAtLogin(params)

    expect(user.isBitrixAdmin).toBe(true)
  })

  it('falha o login para usuário inativo', async () => {
    respond({ profile: [[]], 'user.current': {} })

    await expect(resolveBitrixUserAtLogin(params)).rejects.toThrow(/profile/)
  })
})
