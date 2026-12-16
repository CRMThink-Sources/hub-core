import { axiosGenesys } from '@/infra/client/axios-genesys'

/** O baseURL já termina em /api — repetir aqui geraria /api/api/genesys. */
const BASE = '/genesys'

/** As duas metades divergem: portal registrado não implica credencial preenchida. */
export type SetupStatus = {
  appId: string
  domainId: string
  region: string
  placementBound: boolean
  /** Placements que deveriam estar no portal e não estão, pelo código. */
  missingPlacements: string[]
  activityTypeRegistered: boolean
  /** Credencial de servidor presente; o modo PEF nao a exige. */
  serverCredentials: boolean
  /** Nome da org do Genesys, quando a credencial já foi validada. */
  orgName: string | null
  genesysConfigured: boolean
}

export async function getSetupStatus(): Promise<SetupStatus> {
  return (await axiosGenesys().get(
    `${BASE}/setup/status`,
  )) as unknown as SetupStatus
}

/** Fechada: região é host, e typo em host chega disfarçado de credencial inválida. */
export const GENESYS_REGIONS = [
  { value: 'sae1.pure.cloud', label: 'São Paulo (sae1.pure.cloud)' },
  { value: 'mypurecloud.com', label: 'US East (mypurecloud.com)' },
  { value: 'usw2.pure.cloud', label: 'US West (usw2.pure.cloud)' },
  { value: 'cac1.pure.cloud', label: 'Canadá (cac1.pure.cloud)' },
  { value: 'mypurecloud.ie', label: 'Irlanda (mypurecloud.ie)' },
  { value: 'euw2.pure.cloud', label: 'Londres (euw2.pure.cloud)' },
  { value: 'mypurecloud.de', label: 'Frankfurt (mypurecloud.de)' },
  { value: 'aps1.pure.cloud', label: 'Mumbai (aps1.pure.cloud)' },
  { value: 'apne2.pure.cloud', label: 'Seul (apne2.pure.cloud)' },
  { value: 'mypurecloud.jp', label: 'Tóquio (mypurecloud.jp)' },
  { value: 'mypurecloud.com.au', label: 'Sydney (mypurecloud.com.au)' },
] as const

/** Sem secret: ele nunca volta do servidor, nem mascarado. */
export type OrgConfig = {
  configured: boolean
  region: string
  pefAppName: string | null
  /** A metade de servidor é opcional e tem estado próprio. */
  serverCredentials: boolean
  clientId: string | null
  orgId: string | null
  orgName: string | null
  verifiedAt: string | null
  /** Token que o parceiro cola na credencial da integração no Genesys. */
  inboundToken: string | null
  /** Número remetente dos templates; nulo = aba de WhatsApp desligada. */
  whatsappIntegrationId: string | null
  whatsappIntegrationName: string | null
}

export async function getOrgConfig(): Promise<OrgConfig> {
  return (await axiosGenesys().get(`${BASE}/config`)) as unknown as OrgConfig
}

export async function saveOrgConfig(input: {
  region: string
  pefAppName: string | null
  clientId?: string | null
  clientSecret?: string | null
  /** Ausente mantém o gravado; `null` desliga o WhatsApp. */
  whatsappIntegrationId?: string | null
}): Promise<OrgConfig> {
  return (await axiosGenesys().put(
    `${BASE}/config`,
    input,
  )) as unknown as OrgConfig
}

export type WhatsappIntegration = {
  id: string
  name: string
  phoneNumber: string | null
  status: string | null
}

export async function listWhatsappIntegrations(): Promise<
  WhatsappIntegration[]
> {
  return (await axiosGenesys().get(
    `${BASE}/config/whatsapp/integrations`,
  )) as unknown as WhatsappIntegration[]
}

export function apiErrorMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback
}
