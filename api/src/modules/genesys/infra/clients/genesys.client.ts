import axios, { isAxiosError } from 'axios'
import { genesysError } from '../../errors/catalog'

export type GenesysCredentials = {
  clientId: string
  clientSecret: string
  /** Host da região, sem esquema. Ex.: `sae1.pure.cloud`. */
  region: string
}

export type GenesysOrg = {
  id: string
  name: string
}

/** Subconjunto de `GET /api/v2/conversations/{id}` que o card usa. */
export type GenesysConversation = {
  id: string
  recordingState?: string
  participants: {
    purpose: string
    name?: string
    /** `tel:+55...` do lado do participante; `ani`/`dnis` = origem/destino. */
    address?: string
    ani?: string
    dnis?: string
    queueName?: string
    wrapupRequired?: boolean
    wrapup?: { code?: string; name?: string; notes?: string }
    calls?: { recording?: boolean }[]
  }[]
}

export type GenesysSegment = {
  segmentType: string
  disconnectType?: string
  segmentEnd?: string
}

/** Subconjunto de `GET /api/v2/analytics/conversations/{id}/details`. Métricas em ms. */
export type GenesysConversationDetails = {
  mediaStatsMinConversationMos?: number
  participants: {
    purpose: string
    sessions?: {
      mediaType?: string
      metrics?: { name: string; value: number }[]
      segments?: GenesysSegment[]
    }[]
  }[]
}

/** `recordingmetadata` lista sem transcodificar — barato para saber se existe. */
export type GenesysRecordingMetadata = { id: string }

export type GenesysRecording = {
  id: string
  startTime?: string
  endTime?: string
  /** Chave por canal; cada valor traz uma URL assinada de vida curta. */
  mediaUris?: Record<string, { mediaUri?: string }>
}

export type GenesysRecordingsResult =
  | { status: 'ready'; recordings: GenesysRecording[] }
  | { status: 'processing' }
  | { status: 'none' }

export type GenesysWhatsappIntegration = {
  id: string
  name: string
  phoneNumber?: string
  status?: string
}

/** Resposta pronta do tipo `MessagingTemplate`: o cadastro do template no Genesys. */
export type GenesysMessagingTemplate = {
  id: string
  name: string
  responseType?: string
  texts?: { content?: string; contentType?: string }[]
  substitutions?: { id: string; description?: string; defaultValue?: string }[]
  messagingTemplate?: {
    whatsApp?: {
      name?: string
      language?: string
      buttons?: { type?: string; contentText?: string }[]
    }
  }
}

export type SendTemplateInput = {
  fromAddress: string
  toAddress: string
  responseId: string
  bodyParameters: { id: string; value: string }[]
}

export type SentMessage = { id: string; conversationId: string }

export type GenesysMessagingConversation = {
  id: string
  participants: {
    id: string
    purpose: string
    state?: string
    endTime?: string
    messages?: {
      messageId?: string
      messageStatus?: string
      messageTime?: string
      errorInfo?: { code?: string; message?: string }
    }[]
  }[]
}

export type GenesysNormalizedContent = {
  contentType?: string
  attachment?: { mediaType?: string; filename?: string; text?: string }
  buttonResponse?: { text?: string; payload?: string }
  text?: { body?: string }
}

/** `textBody` saiu do contrato: o texto vem em `normalizedMessage`. */
export type GenesysMessage = {
  id: string
  status?: string
  direction?: string
  timestamp?: string
  normalizedMessage?: {
    type?: string
    text?: string
    content?: GenesysNormalizedContent[]
  }
}

type Paged<T> = { entities?: T[]; pageCount?: number }

const PAGE_SIZE = 100

// Teto de páginas: org com milhares de respostas prontas não trava a aba.
const MAX_PAGES = 10

/** Por org: host sai da região, e a plataforma não tem host global. */
export class GenesysClient {
  private token: Promise<string> | null = null

  constructor(private readonly credentials: GenesysCredentials) {}

  private get apiBaseUrl(): string {
    return `https://api.${this.credentials.region}`
  }

  private get loginBaseUrl(): string {
    return `https://login.${this.credentials.region}`
  }

  /** Secret vai no header Basic — esta plataforma não aceita no corpo. */
  async fetchAccessToken(): Promise<string> {
    const basic = Buffer.from(
      `${this.credentials.clientId}:${this.credentials.clientSecret}`,
    ).toString('base64')

    try {
      const response = await axios.post<{ access_token?: string }>(
        `${this.loginBaseUrl}/oauth/token`,
        new URLSearchParams({ grant_type: 'client_credentials' }),
        {
          headers: {
            Authorization: `Basic ${basic}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          timeout: 15_000,
        },
      )

      const token = response.data.access_token
      if (!token) throw genesysError('genesys.auth.token_missing')

      return token
    } catch (error) {
      // 400/401 aqui é credencial errada, não indisponibilidade.
      if (
        isAxiosError(error) &&
        isCredentialRejection(error.response?.status)
      ) {
        throw genesysError('genesys.auth.invalid_credentials', error)
      }
      throw genesysError('genesys.api.request_failed', error)
    }
  }

  /** Chamada de validação: cobre secret, região e de qual org é a credencial. */
  async fetchOrganization(): Promise<GenesysOrg> {
    const token = await this.fetchAccessToken()

    try {
      const response = await axios.get<{ id?: string; name?: string }>(
        `${this.apiBaseUrl}/api/v2/organizations/me`,
        {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 15_000,
        },
      )

      return {
        id: response.data.id ?? '',
        name: response.data.name ?? '',
      }
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 403) {
        throw genesysError('genesys.auth.missing_permission', error)
      }
      throw genesysError('genesys.api.request_failed', error)
    }
  }

  getConversation(id: string): Promise<GenesysConversation | null> {
    return this.getOrNull(`/api/v2/conversations/${encodeURIComponent(id)}`)
  }

  /** 404 logo após a ligação: o analytics ainda não processou a conversa. */
  getConversationDetails(
    id: string,
  ): Promise<GenesysConversationDetails | null> {
    return this.getOrNull(
      `/api/v2/analytics/conversations/${encodeURIComponent(id)}/details`,
    )
  }

  /** `[]` quando a conversa existe e não foi gravada. */
  getRecordingMetadata(id: string): Promise<GenesysRecordingMetadata[] | null> {
    return this.getOrNull(
      `/api/v2/conversations/${encodeURIComponent(id)}/recordingmetadata`,
    )
  }

  /**
   * Transcodifica sob demanda: 202 enquanto o arquivo não fica pronto dentro do
   * `maxWaitMs`. Ligação não atendida não tem gravação e responde 404.
   */
  async getRecordings(id: string): Promise<GenesysRecordingsResult> {
    const { status, data } = await this.get<GenesysRecording[]>(
      `/api/v2/conversations/${encodeURIComponent(id)}/recordings`,
      { formatId: 'MP3', maxWaitMs: 5000 },
    )

    if (status === 202) return { status: 'processing' }
    if (!data?.length) return { status: 'none' }

    return { status: 'ready', recordings: data }
  }

  async listWhatsappIntegrations(): Promise<GenesysWhatsappIntegration[]> {
    return this.getAllPages<GenesysWhatsappIntegration>(
      '/api/v2/conversations/messaging/integrations/whatsapp',
    )
  }

  /**
   * Por biblioteca, e não pelo `responses/query`: o GET pagina por
   * `pageNumber`, documentado. A mesma resposta pode estar em duas bibliotecas.
   */
  async listMessagingTemplates(): Promise<GenesysMessagingTemplate[]> {
    const libraries = await this.getAllPages<{ id: string }>(
      '/api/v2/responsemanagement/libraries',
    )

    const byId = new Map<string, GenesysMessagingTemplate>()
    for (const library of libraries) {
      const responses = await this.getAllPages<GenesysMessagingTemplate>(
        '/api/v2/responsemanagement/responses',
        { libraryId: library.id },
      )
      for (const response of responses) {
        if (response.responseType === 'MessagingTemplate') {
          byId.set(response.id, response)
        }
      }
    }

    return [...byId.values()]
  }

  /** O 202 só diz que o Genesys aceitou; a entrega se confere em `getMessage`. */
  async sendTemplate(input: SendTemplateInput): Promise<SentMessage> {
    const data = await this.request<SentMessage>(
      'post',
      '/api/v2/conversations/messages/agentless',
      {
        data: {
          fromAddress: input.fromAddress,
          toAddress: input.toAddress,
          toAddressMessengerType: 'whatsapp',
          messagingTemplate: {
            responseId: input.responseId,
            bodyParameters: input.bodyParameters,
          },
        },
      },
    )

    if (!data?.id || !data.conversationId) {
      throw genesysError('genesys.api.request_failed')
    }
    return { id: data.id, conversationId: data.conversationId }
  }

  getMessagingConversation(
    conversationId: string,
  ): Promise<GenesysMessagingConversation | null> {
    return this.getOrNull(
      `/api/v2/conversations/messages/${encodeURIComponent(conversationId)}`,
    )
  }

  /** Substitui só as chaves enviadas; as demais ficam como estavam. */
  async patchParticipantAttributes(
    conversationId: string,
    participantId: string,
    attributes: Record<string, string>,
  ): Promise<void> {
    await this.request(
      'patch',
      `/api/v2/conversations/messages/${encodeURIComponent(conversationId)}/participants/${encodeURIComponent(participantId)}/attributes`,
      { data: { attributes } },
    )
  }

  getMessage(
    conversationId: string,
    messageId: string,
  ): Promise<GenesysMessage | null> {
    return this.getOrNull(
      `/api/v2/conversations/messages/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
    )
  }

  private async getAllPages<T>(
    path: string,
    params: Record<string, string> = {},
  ): Promise<T[]> {
    const items: T[] = []

    for (let page = 1; page <= MAX_PAGES; page++) {
      const data = await this.getOrNull<Paged<T>>(path, {
        ...params,
        pageSize: PAGE_SIZE,
        pageNumber: page,
      })
      items.push(...(data?.entities ?? []))
      if (!data?.pageCount || page >= data.pageCount) break
    }

    return items
  }

  private async getOrNull<T>(
    path: string,
    params?: Record<string, string | number>,
  ): Promise<T | null> {
    return (await this.get<T>(path, params)).data
  }

  private async get<T>(
    path: string,
    params?: Record<string, string | number>,
  ): Promise<{ status: number; data: T | null }> {
    // Fora do try: credencial recusada já vem classificada e não pode virar request_failed.
    const token = await this.accessToken()

    try {
      const response = await axios.get<T>(`${this.apiBaseUrl}${path}`, {
        headers: { Authorization: `Bearer ${token}` },
        params,
        timeout: 15_000,
      })
      return { status: response.status, data: response.data }
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined
      if (status === 404) return { status, data: null }
      throw toGenesysError(error)
    }
  }

  private async request<T>(
    method: 'post' | 'patch',
    path: string,
    { data }: { data: unknown },
  ): Promise<T | null> {
    const token = await this.accessToken()

    try {
      const response = await axios.request<T>({
        method,
        url: `${this.apiBaseUrl}${path}`,
        data,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        timeout: 15_000,
      })
      return response.data ?? null
    } catch (error) {
      throw toGenesysError(error)
    }
  }

  private accessToken(): Promise<string> {
    this.token ??= this.fetchAccessToken()
    return this.token
  }
}

/** `code` vem no corpo do erro do Genesys: é ele que separa número inválido de resto. */
function toGenesysError(error: unknown) {
  if (!isAxiosError(error))
    return genesysError('genesys.api.request_failed', error)

  const status = error.response?.status
  const code = (error.response?.data as { code?: string } | undefined)?.code

  if (status === 403)
    return genesysError('genesys.auth.missing_permission', error)
  if (status === 429) return genesysError('genesys.api.rate_limited', error)
  if (status === 400 && code === 'invalid.whatsapp.address') {
    return genesysError('genesys.whatsapp.invalid_address', error)
  }
  return genesysError('genesys.api.request_failed', error)
}

function isCredentialRejection(status: number | undefined): boolean {
  return status === 400 || status === 401
}
