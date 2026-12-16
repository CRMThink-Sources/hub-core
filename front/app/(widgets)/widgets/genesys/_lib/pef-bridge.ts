/** Mensagens que o framework.js manda para cá. */
export type PefInbound =
  | { type: 'screenPop'; data: ScreenPopData }
  | { type: 'interactionSubscription'; data: InteractionEvent }
  | { type: 'userActionSubscription'; data: unknown }
  | { type: 'notificationSubscription'; data: unknown }
  | { type: 'processCallLog'; data: ProcessCallLogData }
  | { type: 'openCallLog'; data: unknown }
  | { type: 'contactSearch'; data: { searchString: string } }

/**
 * `state` vem traduzido no idioma do agente ("CONECTADO") — decidir pelas flags.
 * `id` é o conversationId da Genesys.
 */
export type PefInteraction = {
  id: string
  phone: string
  displayAddress: string
  calledNumber?: string
  name: string
  remoteName?: string
  state: string
  direction: 'Inbound' | 'Outbound'
  isConnected: boolean
  isDisconnected: boolean
  isDone: boolean
  startTime?: string
  connectedTime?: string
  endTime?: string
  interactionDurationSeconds?: number
}

export type InteractionEvent =
  | {
      category: 'add' | 'connect' | 'disconnect' | 'acw' | 'deallocate'
      interaction: PefInteraction
    }
  | {
      category: 'change'
      interaction: { old: PefInteraction; new: PefInteraction }
    }

/** `interactionId` carrega a interação inteira, não o id — nome é do framework. */
export type ProcessCallLogData = {
  callLog: Record<string, unknown>
  interactionId: PefInteraction
  eventName: string
}

/** Em `change` vale o estado novo; nos demais a interação vem direto. */
export function currentInteraction(event: InteractionEvent): PefInteraction {
  return event.category === 'change' ? event.interaction.new : event.interaction
}

export type ScreenPopData = {
  searchString?: string | null
  urlPop?: string | null
  searchValue?: string | null
}

export type PefOutbound =
  | {
      type: 'clickToDial'
      /** `autoPlace: false` só preenche o campo do softphone, não disca. */
      data: { number: string; autoPlace: boolean; type?: 'call' }
    }
  | { type: 'sendContactSearch'; data: unknown }
  | { type: 'addAssociation'; data: unknown }
  | { type: 'addAttribute'; data: unknown }

/** Parâmetros que o framework.js lê da query; sem `appName` vale o default dele. */
export function buildEmbedUrl(
  embedUrl: string,
  params: { appName?: string | null; crmDomain: string; language?: string },
): string {
  const url = new URL(embedUrl)

  if (params.appName) url.searchParams.set('appName', params.appName)
  url.searchParams.set('crm_domain', params.crmDomain)
  url.searchParams.set('userLanguage', params.language ?? 'pt-BR')
  // Exigido em deployment privado; sem isso o login tenta renderizar no iframe.
  url.searchParams.set('dedicatedLoginWindow', 'true')

  return url.toString()
}

/**
 * Aceita mensagem só do host do PEF.
 *
 * O `framework.js` posta com `targetOrigin` `"*"` quando `crm_domain` não chega,
 * e não valida origem no caminho inverso — a checagem deste lado é a única que
 * impede outra página injetar evento de interação.
 */
export function isFromPef(event: MessageEvent, embedUrl: string): boolean {
  try {
    return event.origin === new URL(embedUrl).origin
  } catch {
    return false
  }
}

export function parseInbound(raw: unknown): PefInbound | null {
  if (typeof raw !== 'string') return null

  try {
    const parsed = JSON.parse(raw) as PefInbound
    return parsed && typeof parsed.type === 'string' ? parsed : null
  } catch {
    return null
  }
}

export function postToPef(
  frame: HTMLIFrameElement | null,
  embedUrl: string,
  message: PefOutbound,
): void {
  if (!frame?.contentWindow) return

  const origin = new URL(embedUrl).origin

  frame.contentWindow.postMessage(JSON.stringify(message), origin)
}
