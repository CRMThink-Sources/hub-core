/** Segredos circulam em claro aqui; a fronteira de cifragem é o repositório. */
export type GenesysOrgConfig = {
  appId: string
  region: string
  pefAppName: string | null
  /** Nulos no modo PEF: lá quem autentica é o agente, pelo próprio Genesys. */
  clientId: string | null
  clientSecret: string | null
  orgId: string | null
  orgName: string | null
  inboundToken: string
  verifiedAt: Date | null
  /** `fromAddress` dos templates. Nulo = aba de WhatsApp desabilitada. */
  whatsappIntegrationId: string | null
  whatsappIntegrationName: string | null
}

export type GenesysOrgConfigInput = Omit<GenesysOrgConfig, 'appId'>

export interface GenesysOrgConfigRepository {
  findByAppId(appId: string): Promise<GenesysOrgConfig | null>
  upsertByAppId(
    appId: string,
    input: GenesysOrgConfigInput,
  ): Promise<GenesysOrgConfig>
}
