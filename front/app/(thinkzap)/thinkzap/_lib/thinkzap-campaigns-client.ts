import axios from 'axios'

import type { ThinkzapHttpClient } from '@/infra/client/axios-thinkzap'
import type {
  CampaignListApiQuery,
  CampaignRecipientsApiQuery,
} from './campaign-filters'
import type { CampaignProgress } from './campaign-progress'
import type { SendStatus } from './send-status'

/** Datas sempre como string ISO 8601 (o fio não tem `Date`). */
export type CampaignTemplate = { name: string; language: string }

export type CampaignListItem = {
  /** O id do lote: o que o detalhe recebe. */
  id: string
  startedAt: string
  lastAt: string
  line: { id: string; name: string }
  /** `null` em campanha por linha Z-API (texto livre, sem template). */
  template: CampaignTemplate | null
  progress: CampaignProgress
}

export type CampaignListResponse = {
  items: CampaignListItem[]
  total: number
  page: number
  limit: number
  /** Janela de retenção do histórico, em dias. */
  retentionDays: number
  /** Minutos sem novo disparo que fecham uma campanha (o agrupamento é do ThinkZap). */
  batchWindowMinutes: number
  /** Opções do filtro de linha. */
  lines: { id: string; name: string }[]
}

export type CampaignFailureReason = {
  /** Código da Meta; `null` quando a falha não veio de uma recusa do provedor. */
  code: string | null
  /** Frase pronta (pode vir em minúsculas: use `capitalizeFirst`). */
  reason: string
  count: number
}

export type CampaignDetail = {
  id: string
  startedAt: string
  lastAt: string
  line: { id: string; name: string }
  template: CampaignTemplate | null
  progress: CampaignProgress
  /** Do mais frequente ao menos frequente; vazio quando nada falhou. */
  failureReasons: CampaignFailureReason[]
  retentionDays: number
}

export type CampaignRecipient = {
  id: string
  createdAt: string
  destination: string
  status: SendStatus
  /** Frase pronta; nula quando o destinatário não falhou. */
  failureReason: string | null
  timestamps: {
    deliveredAt: string | null
    readAt: string | null
    rejectedAt: string | null
  }
}

export type CampaignRecipientsResponse = {
  items: CampaignRecipient[]
  total: number
  page: number
  limit: number
}

/**
 * Detalhe e destinatários: `not-found` cobre toda negação da API (campanha de outra
 * instalação, inexistente, vencida) com o mesmo 404; a tela mostra uma mensagem só.
 */
export type CampaignDetailResult =
  | { kind: 'found'; detail: CampaignDetail }
  | { kind: 'not-found' }

export type CampaignRecipientsResult =
  | { kind: 'found'; page: CampaignRecipientsResponse }
  | { kind: 'not-found' }

const isNotFound = (e: unknown): boolean =>
  axios.isAxiosError(e) && e.response?.status === 404

/** `GET /thinkzap/campaigns` — lista paginada de campanhas (só administrador). */
export async function listCampaigns(
  client: ThinkzapHttpClient,
  query: CampaignListApiQuery,
): Promise<CampaignListResponse> {
  return client.get<CampaignListResponse>('/thinkzap/campaigns', {
    params: query,
  })
}

/**
 * `GET /thinkzap/campaigns/:id`. Só o 404 vira resultado; qualquer outro erro (401, 403,
 * 5xx, rede) propaga para a tela mostrar o estado de erro.
 */
export async function getCampaign(
  client: ThinkzapHttpClient,
  id: string,
): Promise<CampaignDetailResult> {
  try {
    const detail = await client.get<CampaignDetail>(
      `/thinkzap/campaigns/${encodeURIComponent(id)}`,
    )
    return { kind: 'found', detail }
  } catch (e) {
    if (isNotFound(e)) return { kind: 'not-found' }
    throw e
  }
}

/** `GET /thinkzap/campaigns/:id/recipients`. Mesmo tratamento de 404 do detalhe. */
export async function listCampaignRecipients(
  client: ThinkzapHttpClient,
  id: string,
  query: CampaignRecipientsApiQuery,
): Promise<CampaignRecipientsResult> {
  try {
    const page = await client.get<CampaignRecipientsResponse>(
      `/thinkzap/campaigns/${encodeURIComponent(id)}/recipients`,
      { params: query },
    )
    return { kind: 'found', page }
  } catch (e) {
    if (isNotFound(e)) return { kind: 'not-found' }
    throw e
  }
}
