import type {
  GenesysConversation,
  GenesysConversationDetails,
  GenesysRecordingMetadata,
  GenesysSegment,
} from '../infra/clients/genesys.client'

export type CallEndedBy = 'customer' | 'agent' | 'transfer' | 'system'

/** Tempos em ms, como a Genesys entrega. `null` = a Genesys não mediu. */
export type CallSummary = {
  agentName: string | null
  queueName: string | null
  dialingMs: number | null
  talkMs: number | null
  handleMs: number | null
  endedBy: CallEndedBy | null
  mos: number | null
  recorded: boolean
  wrapup: { name: string; notes: string | null } | null
}

// `user` = ligação fora de fila; `agent` = atendida via ACD.
const AGENT_PURPOSES = new Set(['user', 'agent'])

/**
 * `ready: false` enquanto falta algo que ainda vai chegar: o analytics demora a
 * processar, a tabulação só existe depois do pós-atendimento, e a gravação
 * marcada na conversa leva um tempo para aparecer no `recordingmetadata`.
 *
 * `recordings` nulo = não deu para consultar (sem permissão); aí vale só a flag.
 */
export function summarizeCall(
  conversation: GenesysConversation | null,
  details: GenesysConversationDetails | null,
  recordings: GenesysRecordingMetadata[] | null = null,
): { ready: boolean; summary: CallSummary } {
  const agent = conversation?.participants.find(p =>
    AGENT_PURPOSES.has(p.purpose),
  )
  const acd = conversation?.participants.find(p => p.purpose === 'acd')
  const waitingWrapup = Boolean(agent?.wrapupRequired && !agent.wrapup)

  const agentSessions = (details?.participants ?? [])
    .filter(p => AGENT_PURPOSES.has(p.purpose))
    .flatMap(p => p.sessions ?? [])
    .filter(s => !s.mediaType || s.mediaType === 'voice')

  const metric = (name: string): number | null => {
    const values = agentSessions
      .flatMap(s => s.metrics ?? [])
      .filter(m => m.name === name)
      .map(m => m.value)
    return values.length > 0 ? values.reduce((a, b) => a + b, 0) : null
  }

  const wrapupName = agent?.wrapup?.name ?? agent?.wrapup?.code
  const flaggedRecorded = isRecorded(conversation)
  const storedRecording = (recordings?.length ?? 0) > 0
  const waitingRecording =
    flaggedRecorded && recordings !== null && !storedRecording

  return {
    ready:
      conversation !== null &&
      details !== null &&
      !waitingWrapup &&
      !waitingRecording,
    summary: {
      agentName: agent?.name || null,
      queueName: agent?.queueName || acd?.name || null,
      dialingMs: metric('tDialing') ?? metric('tAlert'),
      talkMs: metric('tTalkComplete') ?? metric('tTalk'),
      handleMs: metric('tHandle'),
      endedBy: endedBy(agentSessions.flatMap(s => s.segments ?? [])),
      mos: details?.mediaStatsMinConversationMos ?? null,
      recorded: flaggedRecorded || storedRecording,
      wrapup: wrapupName
        ? { name: wrapupName, notes: agent?.wrapup?.notes || null }
        : null,
    },
  }
}

/** Visto do agente: `peer` é o outro lado desligando; `client`/`endpoint`, o próprio agente. */
function endedBy(segments: GenesysSegment[]): CallEndedBy | null {
  const last = segments
    .filter(s => s.disconnectType)
    .sort((a, b) => (a.segmentEnd ?? '').localeCompare(b.segmentEnd ?? ''))
    .at(-1)

  switch (last?.disconnectType) {
    case undefined:
      return null
    case 'peer':
      return 'customer'
    case 'client':
    case 'endpoint':
      return 'agent'
    case 'transfer':
      return 'transfer'
    default:
      return 'system'
  }
}

function isRecorded(conversation: GenesysConversation | null): boolean {
  if (!conversation) return false
  if (conversation.recordingState && conversation.recordingState !== 'NONE') {
    return true
  }
  return conversation.participants.some(p =>
    (p.calls ?? []).some(c => c.recording),
  )
}
