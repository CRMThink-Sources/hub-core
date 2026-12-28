import { prisma } from '@/config/prisma.js'
import {
  decryptTokenNullable,
  decryptToken,
  encryptToken,
  encryptTokenNullable,
} from '@/shared/infra/crypto/token-cipher'
import type {
  GenesysOrgConfig,
  GenesysOrgConfigInput,
  GenesysOrgConfigRepository,
} from '@/modules/genesys/domain/repositories/genesys-org-config.repository'

type Row = {
  appId: string
  region: string
  pefAppName: string | null
  clientId: string | null
  clientSecret: string | null
  orgId: string | null
  orgName: string | null
  inboundToken: string
  verifiedAt: Date | null
  whatsappIntegrationId: string | null
  whatsappIntegrationName: string | null
}

/** Os dois segredos são cifrados: um autentica a gente lá, o outro eles aqui. */
function toDomain(row: Row): GenesysOrgConfig {
  return {
    ...row,
    clientSecret: decryptTokenNullable(row.clientSecret),
    inboundToken: decryptToken(row.inboundToken),
  }
}

export class PrismaGenesysOrgConfigRepository implements GenesysOrgConfigRepository {
  async findByAppId(appId: string): Promise<GenesysOrgConfig | null> {
    const row = await prisma.genesysOrgConfig.findUnique({ where: { appId } })
    return row ? toDomain(row) : null
  }

  async upsertByAppId(
    appId: string,
    input: GenesysOrgConfigInput,
  ): Promise<GenesysOrgConfig> {
    const data = {
      region: input.region,
      pefAppName: input.pefAppName,
      clientId: input.clientId,
      clientSecret: encryptTokenNullable(input.clientSecret),
      orgId: input.orgId,
      orgName: input.orgName,
      inboundToken: encryptToken(input.inboundToken),
      verifiedAt: input.verifiedAt,
      whatsappIntegrationId: input.whatsappIntegrationId,
      whatsappIntegrationName: input.whatsappIntegrationName,
    }

    const row = await prisma.genesysOrgConfig.upsert({
      where: { appId },
      create: { appId, ...data },
      update: data,
    })

    return toDomain(row)
  }
}
