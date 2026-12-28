import { describe, expect, it, vi } from 'vitest'
import {
  CallAgentAccess,
  type BitrixIdentityReader,
  type CallInstallationReader,
} from './call-agent-access'
import { DEFAULT_CONNECTOR_SETTINGS } from '@/modules/thinkzap/domain/value-objects/connector-settings'
import type { GetAplicationContext } from '@/modules/application/application/get-aplication-context'

vi.mock('@/modules/thinkzap/domain/connector-trial', () => ({
  resolveLineEntitlement: (subscription: { blocked?: boolean }) =>
    subscription.blocked ? 'inactive' : 'active',
}))

const installation = {
  domainId: 'd1',
  domain: 'portal.bitrix24.com.br',
  appId: 'app-1',
}
const credentials = { domain: 'portal.bitrix24.com.br', accessToken: 'AT' }

const line = (settings: Partial<typeof DEFAULT_CONNECTOR_SETTINGS> = {}) => ({
  id: 'i1',
  name: 'Comercial',
  settings: {
    ...DEFAULT_CONNECTOR_SETTINGS,
    callsEnabled: true,
    callAgentUserIds: ['7'],
    ...settings,
  },
  metadata: {
    provider: 'ZAPI',
    zApiInstanceId: 'Z-1',
    zApiInstanceToken: 'TOKEN',
  },
})

function makeSut(
  options: {
    userId?: string | null
    installed?: boolean
    enabled?: boolean
    item?: ReturnType<typeof line>
    blocked?: boolean
  } = {},
) {
  const find = vi
    .fn<CallInstallationReader['find']>()
    .mockResolvedValue(options.installed === false ? null : installation)
  const currentUserId = vi
    .fn<BitrixIdentityReader['currentUserId']>()
    .mockResolvedValue(options.userId === undefined ? '7' : options.userId)
  const execute = vi.fn().mockResolvedValue({
    subscriptions: [
      { blocked: options.blocked, items: [options.item ?? line()] },
    ],
  }) as unknown as GetAplicationContext['execute']

  const access = new CallAgentAccess(
    { find },
    { currentUserId },
    { execute },
    'crmthink.thinkzap',
    () => options.enabled ?? true,
  )
  return { access, currentUserId }
}

const agent = { ...installation, bitrixUserId: '7' }

describe('CallAgentAccess', () => {
  it('confirma o usuário no portal gravado, não no host enviado', async () => {
    const { access, currentUserId } = makeSut()

    await expect(
      access.authenticate({ ...credentials, domain: 'outro.exemplo.com' }),
    ).resolves.toEqual(agent)
    expect(currentUserId).toHaveBeenCalledWith('portal.bitrix24.com.br', 'AT')
  })

  it.each([
    ['o Bitrix não confirma o token', { userId: null }],
    ['o portal não tem o app instalado', { installed: false }],
  ])('recusa quando %s', async (_, options) => {
    const { access } = makeSut(options)

    await expect(access.authenticate(credentials)).rejects.toMatchObject({
      errorCode: 'thinkzap.call.identity_unconfirmed',
    })
  })

  it('entrega a linha ao atendente', async () => {
    const { access } = makeSut()

    await expect(access.assertLine(agent, 'i1')).resolves.toMatchObject({
      instanceId: 'Z-1',
    })
  })

  it.each([
    ['não é atendente', { item: line({ callAgentUserIds: ['8'] }) }],
    [
      'a linha está com ligações desligadas',
      { item: line({ callsEnabled: false }) },
    ],
    ['a assinatura está bloqueada', { blocked: true }],
    ['o ambiente não habilita ligações', { enabled: false }],
  ])('recusa a linha quando %s', async (_, options) => {
    const { access } = makeSut(options)

    await expect(access.assertLine(agent, 'i1')).rejects.toMatchObject({
      errorCode: 'thinkzap.call.line_denied',
    })
  })
})
