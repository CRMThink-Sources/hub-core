import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { GENESYS_ACTIVITY_TYPE_ID } from './ensure-genesys-activity-type'
import type { CallEndedBy, CallSummary } from './summarize-call'

/** `ORIGINATOR_ID` das atividades de ligação; com o conversationId vira a chave de idempotência. */
export const GENESYS_CALL_ORIGINATOR = 'GENESYS'

/**
 * Tela do player no front. O `openRestApp` abre o handler principal do app, que
 * lê `route` do `actionParams` e redireciona.
 */
export const GENESYS_RECORDING_ROUTE = '/widgets/genesys/gravacao'

export type CallActivityInput = {
  ownerTypeId: number
  ownerId: number
  conversationId: string
  direction: 'Inbound' | 'Outbound'
  phone: string | null
  remoteName: string | null
  /** Ausente quando a ligação nunca foi atendida. */
  connectedTime: string | null
  durationSeconds: number
}

type ActivityRow = { ID?: string | number; id?: string | number }

export async function registerCallActivity(
  client: BitrixMethodCaller,
  input: CallActivityInput,
): Promise<{ activityId: string | number | null; created: boolean }> {
  const existing = await findCallActivity(client, input)
  if (existing != null) return { activityId: existing, created: false }

  const res = (await client.callMethod(
    'crm.activity.configurable.add',
    buildCallActivity(input),
  )) as (CreatedActivity & { result?: CreatedActivity }) | undefined

  // `BitrixClient` devolve o envelope `{ result }`; outros callers já desembrulham.
  const id = res?.result?.activity?.id ?? res?.activity?.id ?? null

  return { activityId: id, created: true }
}

type CreatedActivity = { activity?: { id?: string | number } }

/** Um disconnect pode chegar duas vezes (duas abas do card, reload no meio). */
async function findCallActivity(
  client: BitrixMethodCaller,
  input: CallActivityInput,
): Promise<string | number | null> {
  const res = (await client.callMethod('crm.activity.list', {
    filter: {
      OWNER_TYPE_ID: input.ownerTypeId,
      OWNER_ID: input.ownerId,
      ORIGINATOR_ID: GENESYS_CALL_ORIGINATOR,
      ORIGIN_ID: input.conversationId,
    },
    select: ['ID'],
  })) as ActivityRow[] | { result?: ActivityRow[] }

  const rows = Array.isArray(res) ? res : (res?.result ?? [])
  const row = rows[0]

  return row ? (row.ID ?? row.id ?? null) : null
}

const ENDED_BY_LABEL: Record<CallEndedBy, string> = {
  customer: 'Cliente',
  agent: 'Agente',
  transfer: 'Transferência',
  system: 'Sistema / falha',
}

/**
 * Sem nome cadastrado, a Genesys preenche com o tipo da linha ("Mobile Number,
 * Brazil") ou repete o próprio número — nenhum dos dois identifica ninguém.
 */
export function isGenericRemoteName(
  name: string,
  phone: string | null,
): boolean {
  if (/\bnumber,\s*[^,]+$/i.test(name.trim())) return true

  const digits = name.replace(/\D/g, '')
  return digits.length >= 8 && digits === phone?.replace(/\D/g, '')
}

/** Sem `summary` o card sai só com o que o softphone sabe; o enriquecimento completa depois. */
export function buildCallActivity(
  input: CallActivityInput,
  summary?: CallSummary,
): Record<string, unknown> {
  const answered = input.connectedTime !== null
  const outbound = input.direction === 'Outbound'
  const counterpart = input.phone ?? 'número desconhecido'

  const blocks: Record<string, unknown> = {
    number: withTitle('Número', counterpart),
  }
  if (input.remoteName && !isGenericRemoteName(input.remoteName, input.phone)) {
    blocks.name = withTitle('Identificação', input.remoteName)
  }

  if (summary) {
    Object.assign(
      blocks,
      summaryBlocks(summary, answered, input.conversationId),
    )
  } else if (answered) {
    blocks.duration = withTitle(
      'Duração',
      formatDuration(input.durationSeconds),
    )
  }

  blocks.conversation = withTitle('ID da ligação', input.conversationId)

  return {
    ownerTypeId: input.ownerTypeId,
    ownerId: input.ownerId,
    fields: {
      typeId: GENESYS_ACTIVITY_TYPE_ID,
      completed: true,
      originatorId: GENESYS_CALL_ORIGINATOR,
      originId: input.conversationId,
    },
    layout: {
      icon: { code: 'call-completed' },
      header: {
        title: outbound ? 'Ligação de saída' : 'Ligação recebida',
        tags: {
          status: answered
            ? { type: 'success', title: 'Atendida' }
            : { type: 'failure', title: 'Não atendida' },
        },
      },
      // `logo` é obrigatório no BodyDto e aceita só os códigos do enum do Bitrix.
      body: {
        logo: { code: outbound ? 'call-outgoing' : 'call-incoming' },
        blocks,
      },
    },
  }
}

function summaryBlocks(
  summary: CallSummary,
  answered: boolean,
  conversationId: string,
): Record<string, unknown> {
  const blocks: Record<string, unknown> = {}
  const seconds = (ms: number | null) =>
    ms === null ? null : formatDuration(ms / 1000)

  if (summary.agentName) blocks.agent = withTitle('Agente', summary.agentName)
  if (summary.queueName) blocks.queue = withTitle('Fila', summary.queueName)

  const dialing = seconds(summary.dialingMs)
  if (dialing) blocks.dialing = withTitle('Chamando', dialing)

  const talk = seconds(summary.talkMs)
  if (answered && talk) blocks.talk = withTitle('Conversa', talk)

  const handle = seconds(summary.handleMs)
  if (handle) blocks.handle = withTitle('Duração total', handle)

  if (summary.endedBy) {
    blocks.endedBy = withTitle('Encerrada por', ENDED_BY_LABEL[summary.endedBy])
  }
  if (answered && summary.mos !== null) {
    blocks.quality = withTitle('Qualidade', formatQuality(summary.mos))
  }

  if (summary.wrapup) {
    blocks.wrapup = withTitle('Tabulação', summary.wrapup.name)
    if (summary.wrapup.notes) {
      blocks.notes = withTitle('Notas do agente', summary.wrapup.notes, true)
    }
  }

  blocks.recording = summary.recorded
    ? withBlock('Gravação', recordingLink(conversationId))
    : withTitle('Gravação', 'Não gravada')

  return blocks
}

/** A URL do áudio expira; o link guarda só a conversa e o player busca na hora. */
function recordingLink(conversationId: string): Record<string, unknown> {
  return {
    type: 'link',
    properties: {
      text: 'Ouvir gravação',
      action: {
        type: 'openRestApp',
        actionParams: { route: GENESYS_RECORDING_ROUTE, conversationId },
        sliderParams: { title: 'Gravação da ligação', width: 640 },
      },
    },
  }
}

function withTitle(
  title: string,
  value: string,
  multiline = false,
): Record<string, unknown> {
  return withBlock(title, {
    type: 'text',
    properties: multiline ? { value, multiline: true } : { value },
  })
}

function withBlock(
  title: string,
  block: Record<string, unknown>,
): Record<string, unknown> {
  return {
    type: 'withTitle',
    properties: { title, inline: true, block },
  }
}

/** Faixas usuais de MOS para voz: ≥4 boa, ≥3,6 aceitável, abaixo disso ruim. */
export function formatQuality(mos: number): string {
  const label = mos >= 4 ? 'Boa' : mos >= 3.6 ? 'Regular' : 'Ruim'
  return `${label} (MOS ${mos.toFixed(1).replace('.', ',')})`
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds))
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60

  return minutes > 0 ? `${minutes}min ${rest}s` : `${rest}s`
}
