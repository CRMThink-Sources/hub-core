import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CallInstallationReader } from '@/modules/thinkzap/application/calls/call-agent-access'

const find = vi.fn<CallInstallationReader['find']>().mockResolvedValue(null)

vi.mock('@/config/prisma.js', () => ({ prisma: {} }))
vi.mock('@/config/prisma', () => ({ prisma: {} }))
vi.mock('@/modules/thinkzap/main/line/make-line-deps', () => ({
  makeLineDeps: () => ({ getAplicationContext: {}, zApiClient: {} }),
}))
vi.mock('@/modules/thinkzap/infra/calls/call-identity.readers', () => ({
  prismaCallInstallationReader: { find },
  bitrixIdentityReader: { currentUserId: vi.fn() },
}))

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('identidade do atendente', () => {
  it('procura a instalação pelo id do app no banco, não pelo code do marketplace', async () => {
    vi.stubEnv('THINKZAP_APP_CODE', 'local.marketplace.thinkzap')
    const { authenticateCallAgent } = await import('./call-routes')

    await expect(
      authenticateCallAgent({ domain: 'p.bitrix24.com.br', accessToken: 'AT' }),
    ).rejects.toThrow()

    expect(find).toHaveBeenCalledWith('p.bitrix24.com.br', 'crmthink.thinkzap')
  })
})
