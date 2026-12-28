import { randomBytes } from 'node:crypto'
import type {
  GenesysOrgConfig,
  GenesysOrgConfigRepository,
} from '../domain/repositories/genesys-org-config.repository'
import { GenesysClient } from '../infra/clients/genesys.client'
import { genesysError } from '../errors/catalog'

export type SaveOrgConfigInput = {
  region: string
  pefAppName: string | null
  /** `undefined` mantém a credencial; `null` apaga e volta ao modo só PEF. */
  clientId?: string | null
  /** Nunca volta para a tela: vazio mantém o gravado. */
  clientSecret?: string | null
  /** `undefined` mantém o gravado; `null` desliga a aba de WhatsApp. */
  whatsappIntegrationId?: string | null
}

export type SaveOrgConfigDeps = {
  configs: GenesysOrgConfigRepository
  makeClient?: (input: {
    clientId: string
    clientSecret: string
    region: string
  }) => Pick<GenesysClient, 'fetchOrganization' | 'listWhatsappIntegrations'>
}

/**
 * Só fala com o Genesys quando a credencial muda ou um número remetente é
 * escolhido: salvar telefonia ou desligar o WhatsApp não pode depender de uma
 * credencial que talvez já tenha sido revogada. O erro sobe sem tratamento —
 * `invalid_credentials` e `missing_permission` pedem ações opostas.
 */
export async function saveOrgConfig(
  { configs, makeClient = defaultClientFactory }: SaveOrgConfigDeps,
  appId: string,
  input: SaveOrgConfigInput,
): Promise<GenesysOrgConfig> {
  const existing = await configs.findByAppId(appId)
  // Preservado: rotacionar quebraria o Data Action já configurado no Genesys.
  const inboundToken = existing?.inboundToken ?? generateInboundToken()

  if (input.clientId === null) {
    if (input.whatsappIntegrationId) {
      throw genesysError('genesys.whatsapp.not_configured')
    }
    return configs.upsertByAppId(appId, {
      region: input.region,
      pefAppName: input.pefAppName,
      clientId: null,
      clientSecret: null,
      orgId: null,
      orgName: null,
      inboundToken,
      verifiedAt: null,
      whatsappIntegrationId: null,
      whatsappIntegrationName: null,
    })
  }

  const clientId = input.clientId ?? existing?.clientId ?? null
  const secret = input.clientSecret || existing?.clientSecret || null

  const credentialChanged =
    clientId !== (existing?.clientId ?? null) ||
    secret !== (existing?.clientSecret ?? null) ||
    input.region !== existing?.region

  const client =
    clientId && secret
      ? makeClient({ clientId, clientSecret: secret, region: input.region })
      : null
  const org =
    client && credentialChanged ? await client.fetchOrganization() : null
  // Número de outra org só falharia no envio.
  const orgSwitched = Boolean(
    org && existing?.orgId && org.id !== existing.orgId,
  )

  const whatsapp = await resolveWhatsappIntegration(
    client,
    input,
    orgSwitched ? null : existing,
  )

  return configs.upsertByAppId(appId, {
    region: input.region,
    pefAppName: input.pefAppName,
    clientId,
    clientSecret: secret,
    orgId: org?.id || existing?.orgId || null,
    orgName: org?.name || existing?.orgName || null,
    inboundToken,
    verifiedAt: org ? new Date() : (existing?.verifiedAt ?? null),
    whatsappIntegrationId: whatsapp.id,
    whatsappIntegrationName: whatsapp.name,
  })
}

async function resolveWhatsappIntegration(
  client: Pick<GenesysClient, 'listWhatsappIntegrations'> | null,
  input: SaveOrgConfigInput,
  existing: GenesysOrgConfig | null,
): Promise<{ id: string | null; name: string | null }> {
  if (input.whatsappIntegrationId === undefined) {
    return {
      id: existing?.whatsappIntegrationId ?? null,
      name: existing?.whatsappIntegrationName ?? null,
    }
  }
  if (input.whatsappIntegrationId === null) return { id: null, name: null }

  if (!client) throw genesysError('genesys.whatsapp.not_configured')

  const integration = (await client.listWhatsappIntegrations()).find(
    i => i.id === input.whatsappIntegrationId,
  )
  if (!integration) throw genesysError('genesys.whatsapp.integration_not_found')

  return { id: integration.id, name: integration.name }
}

function defaultClientFactory(input: {
  clientId: string
  clientSecret: string
  region: string
}) {
  return new GenesysClient(input)
}

/** 32 bytes de entropia. Vai colado na credencial da integração do Genesys. */
function generateInboundToken(): string {
  return randomBytes(32).toString('base64url')
}
