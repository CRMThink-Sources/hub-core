import { prisma } from '@/config/prisma.js'
import type {
  BitrixIdentityReader,
  CallInstallationReader,
} from '@/modules/thinkzap/application/calls/call-agent-access'
import { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'
import { normalizeBitrixDomain } from '@/shared/infra/clients/normalize-bitrix-domain'
import { apiLogger } from '@/shared/infra/logger'

export const prismaCallInstallationReader: CallInstallationReader = {
  async find(domain, appCode) {
    const row = await prisma.domain.findUnique({
      where: { name: normalizeBitrixDomain(domain) },
    })
    if (!row) return null

    const app = await prisma.app.findFirst({
      where: {
        domainId: row.id,
        appCodeId: appCode,
        status: { in: ['ACTIVE', 'TRIAL'] },
      },
    })
    if (!app) return null

    return { domainId: row.id, domain: row.name, appId: app.id }
  },
}

export const bitrixIdentityReader: BitrixIdentityReader = {
  async currentUserId(domain, accessToken) {
    try {
      const user = (await new BitrixRestClient(domain, accessToken).callMethod(
        'user.current',
        {},
      )) as { ID?: string | number } | null
      return user?.ID != null ? String(user.ID) : null
    } catch (error) {
      // Só a mensagem: o erro do axios carrega o access token na requisição.
      apiLogger.warn(
        {
          app: 'thinkzap',
          domain,
          reason: error instanceof Error ? error.message : String(error),
        },
        'Bitrix não confirmou o usuário de uma ligação',
      )
      return null
    }
  },
}
