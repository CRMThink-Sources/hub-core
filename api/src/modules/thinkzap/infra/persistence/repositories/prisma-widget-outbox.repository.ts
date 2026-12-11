import { randomUUID } from 'node:crypto'
import { prisma } from '@/config/prisma'
import type {
  ThinkzapOutboxKind,
  ThinkzapOutboxOrigin,
  ThinkzapOutboxStatus,
} from '@/prisma/client'
import { TRACKED_SEND_ORIGINS } from '@/modules/thinkzap/domain/send-notice'
import type { InteractiveButtonDescriptor } from '@/modules/thinkzap/domain/ports/interactive-button-sender.port'
import type { TemplateButtonParameter } from '@/modules/thinkzap/domain/ports/template-message-sender.port'

export type WidgetOutboxStatus =
  | 'PENDING'
  | 'SENDING'
  | 'SENT'
  | 'FAILED'
  | 'UNKNOWN'

/**
 * O que o worker vai chamar no provider.
 *
 * Mensagem livre e template compartilham a intenção durável inteira — a marca de
 * entrega, o claim condicional, o lock por destino, os efeitos colaterais. O que muda
 * é uma chamada, e é só isso que este discriminador carrega.
 */
export type WidgetOutboxKind =
  | 'TEXT'
  | 'TEMPLATE'
  | 'INTERACTIVE_BUTTON'
  | 'MEDIA'

/** De onde veio o envio — ver o enum `ThinkzapOutboxOrigin` no schema. */
export type WidgetOutboxOrigin =
  | 'WIDGET'
  | 'WIDGET_ATTACHMENT'
  | 'ROBOT_MESSAGE'
  | 'ROBOT_BUTTONS'
  | 'ROBOT_TEMPLATE'
  | 'SMS_CAMPAIGN'
  | 'OPERATOR'
  | 'BOT'

export type OutboxMediaType = 'image' | 'video' | 'audio' | 'document'

/** JSON livre por origem; cada consumidor valida a forma que espera. */
export type OutboxJson = Record<string, unknown>

export type WidgetOutboxRecord = {
  id: string
  clientMessageId: string
  instanceId: string
  subscriptionItemId: string
  domainId: string
  appCode: string
  destination: string
  text: string
  entity: string
  entityId: string
  kind: WidgetOutboxKind
  /** Preenchidos só em `kind: 'TEMPLATE'`. */
  templateName: string | null
  templateLanguage: string | null
  templateParameters: string[] | null
  /** Nome de cada valor, em template nomeado; `null` em posicional e em row antiga. */
  templateParameterNames: string[] | null
  /** Botões dinâmicos do template; `null` em row anterior a eles. */
  templateButtonParameters: TemplateButtonParameter[] | null
  /** Imagem do cabeçalho do template; `null` = envio sem cabeçalho. */
  templateHeaderImageUrl: string | null
  /** Preenchido só em `kind: 'INTERACTIVE_BUTTON'`. */
  buttonPayload: InteractiveButtonDescriptor | null
  status: WidgetOutboxStatus
  providerMessageId: string | null
  /** Wamid (id na Meta); chega no webhook de status, não no envio. */
  metaMessageId: string | null
  timelineNotifiedAt: Date | null
  attempts: number
  lastError: string | null
  /**
   * Operador do Bitrix24 que originou o envio. `null` nas rows gravadas antes da
   * coluna existir — essas entregam sem prefixo de nome.
   */
  operatorBitrixUserId: string | null
  /**
   * Âncoras da campanha de SMS do Bitrix. Preenchidas **só** no envio vindo do handler
   * da campanha; nulas em widget e robô, que não reportam status a lugar nenhum.
   */
  smsSenderCode: string | null
  smsMessageId: string | null
  /** Lote da campanha (só campanha, e só depois da coluna existir). */
  campaignBatchId: string | null
  origin: WidgetOutboxOrigin
  /** Preenchidos só em `kind: 'MEDIA'`. */
  mediaType: OutboxMediaType | null
  mediaSource: OutboxJson | null
  fileName: string | null
  caption: string | null
  dispatchGroupId: string | null
  partIndex: number | null
  dispatchMeta: OutboxJson | null
  bitrixMessageId: string | null
  bitrixChatId: string | null
  originContext: OutboxJson | null
  /** O aviso de envio que acompanha a parte; `null` = envio não acompanhado. */
  sendNoticeId: string | null
  /** Confirmações do provider: mensagem entregue e lida. */
  deliveredAt: Date | null
  readAt: Date | null
  /** Recusa do provider posterior ao aceite: `status` segue `SENT`. */
  rejectedAt: Date | null
  failureCode: string | null
  failureReason: string | null
  queueSeq: number | null
  cadenceWaitUntil: Date | null
  /** Reprocessamentos manuais pelo portal admin; ver `requeueForReprocess`. */
  reprocessCount: number
  lastReprocessedAt: Date | null
  lastReprocessedBy: string | null
  createdAt: Date
  updatedAt: Date
  sentAt: Date | null
}

/** Status que a tela "Falhas de envio" lista: não entregue ou indeterminado. */
export type OutboxFailureStatus = Extract<
  WidgetOutboxStatus,
  'FAILED' | 'UNKNOWN'
>

export type OutboxFailureFilters = {
  statuses: OutboxFailureStatus[]
  /** Parte do nome do portal (`querobombinhas`). */
  domain?: string
  /**
   * O portal exato, para a página do cliente: `acme` não pode trazer `acme-filial`,
   * como o filtro por trecho do nome traria.
   */
  domainId?: string
  origin?: WidgetOutboxOrigin
  from: Date
  to: Date
  page: number
  limit: number
}

export type OutboxFailure = WidgetOutboxRecord & { domainName: string | null }

export type OutboxFailureDetail = OutboxFailure & {
  lastReprocessedByEmail: string | null
}

export type CreateWidgetOutboxInput = {
  clientMessageId: string
  instanceId: string
  subscriptionItemId: string
  domainId: string
  appCode: string
  destination: string
  /** O texto que o contato lê. Em template, o corpo **já resolvido**. */
  text: string
  entity: string
  entityId: string
  /** Ausente = `TEXT`, que é o que toda row anterior ao template é. */
  kind?: WidgetOutboxKind
  templateName?: string
  templateLanguage?: string
  templateParameters?: string[]
  /** Só em template nomeado, na ordem de `templateParameters`; ausente = coluna nula. */
  templateParameterNames?: string[]
  /** Vazio ou ausente = template sem botão dinâmico; a coluna fica nula. */
  templateButtonParameters?: TemplateButtonParameter[]
  /** Ausente = template sem cabeçalho de imagem; a coluna fica nula. */
  templateHeaderImageUrl?: string | null
  /** Preenchido só em `kind: 'INTERACTIVE_BUTTON'`. */
  buttonPayload?: InteractiveButtonDescriptor
  /** Do token da requisição — é o que o worker usa para resolver o nome. */
  operatorBitrixUserId?: string | null
  /**
   * Âncoras da campanha, gravadas só pelo handler de `messageservice`. É o par que o
   * Bitrix precisa para casar o status com a mensagem na tela de campanha, e a marca
   * que diz ao worker que aquele envio veio de uma.
   */
  smsSenderCode?: string | null
  smsMessageId?: string | null
  /** Lote da campanha, resolvido pelo handler; ausente fora de campanha. */
  campaignBatchId?: string | null
  /** Ausente = `WIDGET`, o default do banco. */
  origin?: WidgetOutboxOrigin
  mediaType?: OutboxMediaType
  mediaSource?: OutboxJson
  fileName?: string | null
  caption?: string | null
  dispatchGroupId?: string | null
  partIndex?: number | null
  dispatchMeta?: OutboxJson
  bitrixMessageId?: string | null
  bitrixChatId?: string | null
  originContext?: OutboxJson
  /** Parte que nasce já ligada a um aviso de envio. */
  sendNoticeId?: string | null
}

/** Uma parte de um envio em grupo, com o desfecho que importa para a timeline. */
export type OutboxGroupPart = Pick<
  WidgetOutboxRecord,
  | 'id'
  | 'partIndex'
  | 'destination'
  | 'kind'
  | 'mediaType'
  | 'fileName'
  | 'status'
  | 'lastError'
  | 'dispatchMeta'
  | 'text'
  | 'providerMessageId'
  | 'mediaSource'
>

/**
 * O `template_parameters` volta do MySQL como JSON livre, e o tipo do Prisma para
 * coluna `Json` não promete array de string.
 *
 * Row com JSON de outra forma — escrita à mão, ou de uma versão futura que mude o
 * formato — vira `null` em vez de derrubar a leitura: quem consome trata a ausência
 * como template sem variável, e o guard do despacho recusa o que faltar de fato.
 */
function toBodyParameters(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  return value.every(item => typeof item === 'string') ? value : null
}

/**
 * O `template_button_parameters` volta como JSON livre, mirror de
 * `toBodyParameters`: formato inesperado vira `null`, e o envio sai sem botão em
 * vez de a leitura derrubar o despacho — a Meta recusa se o botão era obrigatório.
 */
function toButtonParameters(value: unknown): TemplateButtonParameter[] | null {
  if (!Array.isArray(value)) return null
  const valid = value.every(item => {
    const candidate = (item ?? {}) as Record<string, unknown>
    return (
      Number.isInteger(candidate.index) &&
      (candidate.subType === 'URL' || candidate.subType === 'COPY_CODE') &&
      typeof candidate.value === 'string'
    )
  })
  return valid ? (value as TemplateButtonParameter[]) : null
}

/**
 * O `button_payload` volta do MySQL como JSON livre, mirror de
 * `toBodyParameters`. Row com formato inesperado vira `null` em vez de
 * derrubar a leitura — quem consome trata a ausência como falta de payload, e
 * o worker recusa o despacho por falta do que precisa, não por exceção.
 */
function toButtonPayload(value: unknown): InteractiveButtonDescriptor | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Record<string, unknown>
  if (typeof candidate.body !== 'string') return null
  if (!Array.isArray(candidate.buttons)) return null
  return candidate as unknown as InteractiveButtonDescriptor
}

function toJson(value: unknown): OutboxJson | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as OutboxJson
}

const MEDIA_TYPES: readonly string[] = ['image', 'video', 'audio', 'document']

function toMediaType(value: string | null): OutboxMediaType | null {
  return value && MEDIA_TYPES.includes(value)
    ? (value as OutboxMediaType)
    : null
}

type OutboxRow = {
  id: string
  clientMessageId: string
  instanceId: string
  subscriptionItemId: string
  domainId: string
  appCode: string
  destination: string
  text: string
  entity: string
  entityId: string
  kind: ThinkzapOutboxKind
  templateName: string | null
  templateLanguage: string | null
  templateParameters: unknown
  templateParameterNames: unknown
  templateButtonParameters: unknown
  templateHeaderImageUrl: string | null
  buttonPayload: unknown
  status: ThinkzapOutboxStatus
  providerMessageId: string | null
  /** Wamid (id na Meta); chega no webhook de status, não no envio. */
  metaMessageId: string | null
  timelineNotifiedAt: Date | null
  attempts: number
  lastError: string | null
  operatorBitrixUserId: string | null
  smsSenderCode: string | null
  smsMessageId: string | null
  campaignBatchId: string | null
  origin: ThinkzapOutboxOrigin
  mediaType: string | null
  mediaSource: unknown
  fileName: string | null
  caption: string | null
  dispatchGroupId: string | null
  partIndex: number | null
  dispatchMeta: unknown
  bitrixMessageId: string | null
  bitrixChatId: string | null
  originContext: unknown
  sendNoticeId: string | null
  deliveredAt: Date | null
  readAt: Date | null
  rejectedAt: Date | null
  failureCode: string | null
  failureReason: string | null
  queueSeq: number | null
  cadenceWaitUntil: Date | null
  reprocessCount: number
  lastReprocessedAt: Date | null
  lastReprocessedBy: string | null
  createdAt: Date
  updatedAt: Date
  sentAt: Date | null
}

/** Exportado para a aba Envios ler as partes com a mesma conversão. */
export function mapRow(row: OutboxRow): WidgetOutboxRecord {
  return {
    id: row.id,
    clientMessageId: row.clientMessageId,
    instanceId: row.instanceId,
    subscriptionItemId: row.subscriptionItemId,
    domainId: row.domainId,
    appCode: row.appCode,
    destination: row.destination,
    text: row.text,
    entity: row.entity,
    entityId: row.entityId,
    kind: row.kind as WidgetOutboxKind,
    templateName: row.templateName,
    templateLanguage: row.templateLanguage,
    templateParameters: toBodyParameters(row.templateParameters),
    templateParameterNames: toBodyParameters(row.templateParameterNames),
    templateButtonParameters: toButtonParameters(row.templateButtonParameters),
    templateHeaderImageUrl: row.templateHeaderImageUrl,
    buttonPayload: toButtonPayload(row.buttonPayload),
    status: row.status as WidgetOutboxStatus,
    providerMessageId: row.providerMessageId,
    metaMessageId: row.metaMessageId,
    timelineNotifiedAt: row.timelineNotifiedAt,
    attempts: row.attempts,
    lastError: row.lastError,
    operatorBitrixUserId: row.operatorBitrixUserId,
    smsSenderCode: row.smsSenderCode,
    smsMessageId: row.smsMessageId,
    campaignBatchId: row.campaignBatchId,
    origin: row.origin as WidgetOutboxOrigin,
    mediaType: toMediaType(row.mediaType),
    mediaSource: toJson(row.mediaSource),
    fileName: row.fileName,
    caption: row.caption,
    dispatchGroupId: row.dispatchGroupId,
    partIndex: row.partIndex,
    dispatchMeta: toJson(row.dispatchMeta),
    bitrixMessageId: row.bitrixMessageId,
    bitrixChatId: row.bitrixChatId,
    originContext: toJson(row.originContext),
    sendNoticeId: row.sendNoticeId,
    deliveredAt: row.deliveredAt,
    readAt: row.readAt,
    rejectedAt: row.rejectedAt,
    failureCode: row.failureCode,
    failureReason: row.failureReason,
    queueSeq: row.queueSeq,
    cadenceWaitUntil: row.cadenceWaitUntil,
    reprocessCount: row.reprocessCount,
    lastReprocessedAt: row.lastReprocessedAt,
    lastReprocessedBy: row.lastReprocessedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    sentAt: row.sentAt,
  }
}

/**
 * Os campos `Json` ficam **fora** do spread quando são `undefined`: numa coluna
 * `Json` do Prisma, `undefined` significa "não escreva" e `null` exigiria
 * `Prisma.DbNull`. Omitir a chave é o único jeito de a row de outro `kind` nascer
 * com a coluna nula sem importar o sentinela aqui. Lista de botões vazia também
 * fica nula: é o mesmo que "sem botão dinâmico".
 */
function toCreateData(input: CreateWidgetOutboxInput) {
  const {
    templateParameters,
    templateParameterNames,
    templateButtonParameters,
    buttonPayload,
    mediaSource,
    dispatchMeta,
    originContext,
    ...rest
  } = input

  return {
    id: randomUUID(),
    ...rest,
    ...(templateParameters ? { templateParameters } : {}),
    ...(templateParameterNames?.length ? { templateParameterNames } : {}),
    ...(templateButtonParameters?.length ? { templateButtonParameters } : {}),
    ...(buttonPayload ? { buttonPayload } : {}),
    ...(mediaSource ? { mediaSource: mediaSource as object } : {}),
    ...(dispatchMeta ? { dispatchMeta: dispatchMeta as object } : {}),
    ...(originContext ? { originContext: originContext as object } : {}),
  }
}

/** Estados terminais que o histórico de envios guarda (a fila em aberto nunca sai). */
const SEND_HISTORY_STATUSES = ['SENT', 'FAILED', 'UNKNOWN'] as const

/**
 * Espelha `isTrackedSend`: origem rastreada e sem `smsMessageId` (a campanha de SMS usa
 * a origem `WIDGET`, mas reporta status pelo provedor de SMS).
 */
const TRACKED_SEND_FILTER = {
  origin: { in: [...TRACKED_SEND_ORIGINS] },
  smsMessageId: null,
}

/**
 * Destinatário de campanha **com lote** (`isCampaignSend` + `campaignBatchId`): a aba
 * Campanhas o consulta pelo mesmo prazo do histórico de envios. A row de campanha sem
 * lote (anterior à coluna) não entra aqui e segue no expurgo de 7 dias das falhas.
 */
const CAMPAIGN_HISTORY_FILTER = {
  smsMessageId: { not: null },
  campaignBatchId: { not: null },
}

/**
 * A fila durável do envio pelo widget.
 *
 * O método que carrega o desenho inteiro é `claimForSending`: ele é um **update
 * condicional**, não um read-then-write. Dois workers processando o mesmo job — o que
 * o BullMQ evita, mas nada garante sob falha de rede e job stalled — só podem ter um
 * vencedor, e é o banco que decide. Ler o status e depois gravá-lo deixaria a janela
 * entre as duas operações aberta, que é exatamente onde a mensagem sairia duas vezes.
 */
export class PrismaWidgetOutboxRepository {
  /**
   * Expurgo por retenção das falhas (`retencao-falhas`): apaga até `limit` intenções em
   * `FAILED`/`UNKNOWN` com mais de `cutoff`, e **só essas** — entregue, pendente ou em
   * envio nunca. Exige `createdAt` **e** `updatedAt` antes do corte: uma intenção
   * reprocessada que falhou de novo ontem continua visível até 7 dias depois dessa
   * última falha, e não some por ter sido criada há mais tempo. O índice
   * `[status, createdAt]` serve ao filtro.
   *
   * **Poupa as rastreadas** (`TRACKED_SEND_ORIGINS`, sem SMS) **e a campanha com lote**:
   * o histórico de envios guarda essas por 90 dias (`deleteExpiredSendHistoryBatch`). Se
   * este expurgo de 7 dias as apagasse, os 90 dias seriam só no papel.
   */
  async deleteExpiredFailuresBatch(
    cutoff: Date,
    limit: number,
  ): Promise<number> {
    const rows = await prisma.thinkzapWidgetOutbox.findMany({
      where: {
        status: { in: ['FAILED', 'UNKNOWN'] },
        createdAt: { lt: cutoff },
        updatedAt: { lt: cutoff },
        NOT: [TRACKED_SEND_FILTER, CAMPAIGN_HISTORY_FILTER],
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: limit,
    })
    if (rows.length === 0) return 0

    const { count } = await prisma.thinkzapWidgetOutbox.deleteMany({
      where: {
        id: { in: rows.map(row => row.id) },
        // Reconfirma o status: entre o select e o delete a intenção pode ter sido reprocessada.
        status: { in: ['FAILED', 'UNKNOWN'] },
      },
    })
    return count
  }

  /**
   * Expurgo do histórico de envios: apaga até `limit` rows de origem rastreada (sem SMS)
   * ou de campanha com lote, em `SENT`, `FAILED` ou `UNKNOWN`, com `createdAt` **e**
   * `updatedAt` antes do corte. Pendente e em envio nunca saem: são trabalho em aberto.
   */
  async deleteExpiredSendHistoryBatch(
    cutoff: Date,
    limit: number,
  ): Promise<number> {
    const rows = await prisma.thinkzapWidgetOutbox.findMany({
      where: {
        status: { in: [...SEND_HISTORY_STATUSES] },
        OR: [TRACKED_SEND_FILTER, CAMPAIGN_HISTORY_FILTER],
        createdAt: { lt: cutoff },
        updatedAt: { lt: cutoff },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: limit,
    })
    if (rows.length === 0) return 0

    const { count } = await prisma.thinkzapWidgetOutbox.deleteMany({
      where: {
        id: { in: rows.map(row => row.id) },
        // Reconfirma status e `updatedAt`: entre o select e o delete a row pode ter
        // voltado para a fila ou sido reprocessada.
        status: { in: [...SEND_HISTORY_STATUSES] },
        updatedAt: { lt: cutoff },
      },
    })
    return count
  }

  /**
   * O lote da campanha mais recente do mesmo provedor da instalação. É o plano B do
   * `ResolveCampaignBatch` quando o Redis falha: se o último disparo tem lote e é
   * recente, o novo destinatário o reutiliza em vez de fragmentar a campanha.
   */
  async findLatestCampaignBatch(
    domainId: string,
    smsSenderCode: string,
  ): Promise<{ campaignBatchId: string; createdAt: Date } | null> {
    const row = await prisma.thinkzapWidgetOutbox.findFirst({
      where: { domainId, smsSenderCode, campaignBatchId: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { campaignBatchId: true, createdAt: true },
    })
    if (!row?.campaignBatchId) return null

    return { campaignBatchId: row.campaignBatchId, createdAt: row.createdAt }
  }

  async create(input: CreateWidgetOutboxInput): Promise<WidgetOutboxRecord> {
    const row = await prisma.thinkzapWidgetOutbox.create({
      data: toCreateData(input),
    })

    return mapRow(row)
  }

  /**
   * Grava as partes de um envio de uma vez, **idempotente**: parte cujo
   * `(instanceId, clientMessageId)` já existe fica como está — reprocessar o mesmo
   * evento do Bitrix não duplica mensagem. Devolve todas as partes pedidas, novas e
   * antigas, na ordem da entrada.
   */
  async createParts(
    inputs: CreateWidgetOutboxInput[],
  ): Promise<WidgetOutboxRecord[]> {
    if (inputs.length === 0) return []

    await prisma.thinkzapWidgetOutbox.createMany({
      data: inputs.map(toCreateData),
      skipDuplicates: true,
    })

    const rows = await prisma.thinkzapWidgetOutbox.findMany({
      where: {
        instanceId: inputs[0]!.instanceId,
        clientMessageId: { in: inputs.map(i => i.clientMessageId) },
      },
    })
    const byClientId = new Map(rows.map(row => [row.clientMessageId, row]))

    return inputs
      .map(i => byClientId.get(i.clientMessageId))
      .filter((row): row is NonNullable<typeof row> => row !== undefined)
      .map(mapRow)
  }

  /** Posição na fila FIFO da linha. Só grava a primeira: a posição não muda. */
  async setQueueSeq(id: string, queueSeq: number): Promise<void> {
    await prisma.thinkzapWidgetOutbox.updateMany({
      where: { id, queueSeq: null },
      data: { queueSeq },
    })
  }

  /** Quando a mensagem adiada pela cadência deve sair — o que o widget mostra. */
  async markWaiting(id: string, waitUntil: Date): Promise<void> {
    await prisma.thinkzapWidgetOutbox.updateMany({
      where: { id, status: 'PENDING' },
      data: { cadenceWaitUntil: waitUntil },
    })
  }

  /** As partes de um grupo, na ordem de `partIndex`. */
  async groupOutcome(dispatchGroupId: string): Promise<OutboxGroupPart[]> {
    const rows = await prisma.thinkzapWidgetOutbox.findMany({
      where: { dispatchGroupId },
      orderBy: { partIndex: 'asc' },
    })
    return rows.map(mapRow).map(r => ({
      id: r.id,
      partIndex: r.partIndex,
      destination: r.destination,
      kind: r.kind,
      mediaType: r.mediaType,
      fileName: r.fileName,
      status: r.status,
      lastError: r.lastError,
      dispatchMeta: r.dispatchMeta,
      text: r.text,
      providerMessageId: r.providerMessageId,
      mediaSource: r.mediaSource,
    }))
  }

  /**
   * Carimbo de idempotência do comentário **agregado** do grupo, na row de
   * `partIndex = 0`. Update condicional: das partes que terminam juntas, só uma
   * vence e publica.
   */
  async claimGroupTimelineNotification(
    dispatchGroupId: string,
  ): Promise<boolean> {
    const { count } = await prisma.thinkzapWidgetOutbox.updateMany({
      where: { dispatchGroupId, partIndex: 0, timelineNotifiedAt: null },
      data: { timelineNotifiedAt: new Date() },
    })
    return count > 0
  }

  /** As rows de uma instalação por `clientMessageId` — o status no widget. */
  async findByClientMessageIds(
    domainId: string,
    clientMessageIds: string[],
  ): Promise<WidgetOutboxRecord[]> {
    if (clientMessageIds.length === 0) return []
    const rows = await prisma.thinkzapWidgetOutbox.findMany({
      where: { domainId, clientMessageId: { in: clientMessageIds } },
    })
    return rows.map(mapRow)
  }

  async findById(id: string): Promise<WidgetOutboxRecord | null> {
    const row = await prisma.thinkzapWidgetOutbox.findUnique({ where: { id } })
    return row ? mapRow(row) : null
  }

  /**
   * A row entregue sob um id de mensagem do provider, ou `null`.
   *
   * Escopada por instância porque `providerMessageId` é único **no provider**, não no
   * sistema: dois portais podem receber o mesmo id de canais diferentes, e é a
   * instância que separa os dois.
   */
  async findByProviderMessageId(
    instanceId: string,
    providerMessageId: string,
  ): Promise<WidgetOutboxRecord | null> {
    const row = await prisma.thinkzapWidgetOutbox.findFirst({
      where: { instanceId, providerMessageId },
    })

    return row ? mapRow(row) : null
  }

  /**
   * A row já gravada para um `message_id` do Bitrix, ou `null`.
   *
   * A idempotência da campanha é o unique da coluna; esta leitura é o caminho feliz
   * dela: retentativa do Bitrix reencontra a row e responde `200` reafirmando o
   * estado, em vez de bater na constraint. A constraint segue sendo a garantia — duas
   * requisições concorrentes passam pelas duas leituras antes de qualquer gravação.
   */
  async findBySmsMessageId(
    smsMessageId: string,
  ): Promise<WidgetOutboxRecord | null> {
    const row = await prisma.thinkzapWidgetOutbox.findUnique({
      where: { smsMessageId },
    })

    return row ? mapRow(row) : null
  }

  /**
   * As partes da resposta que o operador digitou no Bitrix (`origin = OPERATOR`) sob
   * um `message_id`, na ordem do evento. Vazio quando a linha não usa a outbox ou a
   * resposta ainda não chegou ao worker.
   */
  async findOperatorPartsByBitrixMessageId(
    instanceId: string,
    bitrixMessageId: string,
  ): Promise<WidgetOutboxRecord[]> {
    const rows = await prisma.thinkzapWidgetOutbox.findMany({
      where: { instanceId, bitrixMessageId, origin: 'OPERATOR' },
      orderBy: { createdAt: 'asc' },
    })

    return rows.map(mapRow)
  }

  /**
   * Cancela as partes do operador que ainda não foram reivindicadas para envio.
   *
   * Mesmo ponto de `claimForSending`: o `where` com `status: 'PENDING'` é aplicado
   * pelo banco na hora do update, então ou o cancelamento ou o envio vence, nunca os
   * dois. Fica em `FAILED` (e não apagada) para o unique `op:{id}:{parte}` continuar
   * ocupado: reentrega do evento de envio pelo Bitrix não recria a parte. O despacho
   * trata `FAILED` como terminal e tira a row da fila FIFO da linha.
   *
   * Devolve quantas partes foram canceladas.
   */
  async cancelPendingOperatorParts(
    instanceId: string,
    bitrixMessageId: string,
    reason: string,
  ): Promise<number> {
    const { count } = await prisma.thinkzapWidgetOutbox.updateMany({
      where: {
        instanceId,
        bitrixMessageId,
        origin: 'OPERATOR',
        status: 'PENDING',
        providerMessageId: null,
      },
      data: { status: 'FAILED', lastError: reason.slice(0, 2000) },
    })

    return count
  }

  /**
   * Reivindica a intenção para envio. Devolve `true` só para quem venceu.
   *
   * `updateMany` com `where: { status: 'PENDING' }` é o ponto inteiro: o MySQL aplica
   * a condição na hora do update, então a corrida resolve no banco. `count === 0`
   * significa que outro worker chegou primeiro — ou que a row já saiu de `PENDING` por
   * outro motivo — e o chamador **não** pode enviar.
   */
  async claimForSending(id: string): Promise<boolean> {
    const { count } = await prisma.thinkzapWidgetOutbox.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'SENDING', attempts: { increment: 1 } },
    })

    return count > 0
  }

  /** A marca de entrega. Depois disto, nenhuma retentativa chama o provider. */
  async markSent(id: string, providerMessageId: string): Promise<void> {
    await prisma.thinkzapWidgetOutbox.update({
      where: { id },
      data: { status: 'SENT', providerMessageId, sentAt: new Date() },
    })
  }

  async markFailed(id: string, error: string): Promise<void> {
    await prisma.thinkzapWidgetOutbox.update({
      where: { id },
      data: { status: 'FAILED', lastError: error.slice(0, 2000) },
    })
  }

  /**
   * Morte durante a chamada HTTP ao provider. Estado terminal **por decisão**: não há
   * como saber localmente se a mensagem saiu, e reenviar trocaria uma incerteza rara
   * por duplicidade garantida no WhatsApp de quem recebe.
   */
  async markUnknown(id: string, error: string): Promise<void> {
    await prisma.thinkzapWidgetOutbox.update({
      where: { id },
      data: { status: 'UNKNOWN', lastError: error.slice(0, 2000) },
    })
  }

  /**
   * Recusa informada pelo provider depois do aceite. Não mexe em `status`: a
   * mensagem já foi entregue ao provider e não volta para a fila.
   *
   * Update condicional porque o provider repete o webhook de status: só a primeira
   * recusa é gravada, e `true` diz ao chamador que cabe a ele avisar.
   */
  async markRejected(
    id: string,
    input: { code: string | null; reason: string; at: Date },
  ): Promise<boolean> {
    const { count } = await prisma.thinkzapWidgetOutbox.updateMany({
      where: { id, rejectedAt: null },
      data: {
        rejectedAt: input.at,
        failureCode: input.code,
        failureReason: input.reason.slice(0, 2000),
      },
    })

    return count > 0
  }

  /**
   * Grava o Wamid que o webhook de status trouxe. Só o primeiro fica: o id da mensagem
   * não muda, e a reentrega do webhook não precisa reescrever.
   */
  async saveMetaMessageId(id: string, metaMessageId: string): Promise<void> {
    await prisma.thinkzapWidgetOutbox.updateMany({
      where: { id, metaMessageId: null },
      data: { metaMessageId: metaMessageId.slice(0, 255) },
    })
  }

  /**
   * Entrega confirmada pelo provider. Update condicional porque o webhook de status
   * é repetido: só o primeiro horário fica, e `true` diz que este chamador gravou.
   */
  async markDelivered(id: string, at: Date): Promise<boolean> {
    const { count } = await prisma.thinkzapWidgetOutbox.updateMany({
      where: { id, deliveredAt: null },
      data: { deliveredAt: at },
    })

    return count > 0
  }

  /** Leitura confirmada pelo provider; mesma regra de `markDelivered`. */
  async markRead(id: string, at: Date): Promise<boolean> {
    const { count } = await prisma.thinkzapWidgetOutbox.updateMany({
      where: { id, readAt: null },
      data: { readAt: at },
    })

    return count > 0
  }

  /**
   * Liga ao aviso a row informada ou, havendo grupo, todas as partes dele. Só
   * preenche quem ainda não tem aviso: a parte nunca troca de comentário.
   */
  async linkSendNotice(
    where: { rowId: string; dispatchGroupId: string | null },
    noticeId: string,
  ): Promise<void> {
    await prisma.thinkzapWidgetOutbox.updateMany({
      where: {
        ...(where.dispatchGroupId
          ? { dispatchGroupId: where.dispatchGroupId }
          : { id: where.rowId }),
        sendNoticeId: null,
      },
      data: { sendNoticeId: noticeId },
    })
  }

  /** As partes que um aviso resume, na ordem em que o disparo as montou. */
  async findBySendNotice(noticeId: string): Promise<WidgetOutboxRecord[]> {
    const rows = await prisma.thinkzapWidgetOutbox.findMany({
      where: { sendNoticeId: noticeId },
      orderBy: [{ partIndex: 'asc' }, { createdAt: 'asc' }],
    })

    return rows.map(mapRow)
  }

  /**
   * Devolve a intenção para `PENDING` sem consumir a marca de entrega.
   *
   * Para a falha **antes** da chamada ao provider: a retentativa do BullMQ precisa
   * reencontrar a row reivindicável, senão o claim falharia para sempre e o job
   * morreria em `SENDING` sem nunca ter enviado nada.
   */
  async releaseToPending(id: string, error: string): Promise<void> {
    await prisma.thinkzapWidgetOutbox.updateMany({
      where: { id, status: 'SENDING', providerMessageId: null },
      data: { status: 'PENDING', lastError: error.slice(0, 2000) },
    })
  }

  /** Carimbo de idempotência do comentário de timeline. */
  async markTimelineNotified(id: string): Promise<void> {
    await prisma.thinkzapWidgetOutbox.update({
      where: { id },
      data: { timelineNotifiedAt: new Date() },
    })
  }

  /**
   * Limpeza por retenção. Só `SENT`: `FAILED` e `UNKNOWN` ficam até alguém resolver,
   * porque são exatamente as rows que descrevem mensagem que o cliente não recebeu.
   * Poupa as rastreadas: o histórico de envios as guarda pelo prazo dele.
   */
  async deleteSentOlderThan(cutoff: Date): Promise<number> {
    const { count } = await prisma.thinkzapWidgetOutbox.deleteMany({
      where: {
        status: 'SENT',
        createdAt: { lt: cutoff },
        NOT: TRACKED_SEND_FILTER,
      },
    })

    return count
  }

  /** As rows dos ids informados, sem ordem garantida. */
  async findByIds(ids: string[]): Promise<WidgetOutboxRecord[]> {
    if (ids.length === 0) return []
    const rows = await prisma.thinkzapWidgetOutbox.findMany({
      where: { id: { in: ids } },
    })
    return rows.map(mapRow)
  }

  /** Dos ids informados, os que ainda esperam envio — a varredura do sequenciador. */
  async findLiveIds(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set()
    const rows = await prisma.thinkzapWidgetOutbox.findMany({
      where: { id: { in: ids }, status: { in: ['PENDING', 'SENDING'] } },
      select: { id: true },
    })
    return new Set(rows.map(row => row.id))
  }

  /** Alimenta o alerta de pendência antiga (ver task de observabilidade). */
  async countPendingOlderThan(cutoff: Date): Promise<number> {
    return prisma.thinkzapWidgetOutbox.count({
      where: { status: 'PENDING', createdAt: { lt: cutoff } },
    })
  }

  /**
   * Intenções que não chegaram ao contato, para a tela "Falhas de envio" do portal
   * admin. Mais recentes primeiro; usa o índice `[status, createdAt]`.
   *
   * `domain` é busca por parte do nome do portal: resolvida antes em ids, porque a
   * outbox guarda só o uuid do domínio, sem relação no schema.
   */
  async listFailures(
    filters: OutboxFailureFilters,
  ): Promise<{ items: OutboxFailure[]; total: number }> {
    let domainIds: string[] | undefined
    if (filters.domain) {
      const domains = await prisma.domain.findMany({
        where: { name: { contains: filters.domain } },
        select: { id: true },
      })
      domainIds = domains.map(domain => domain.id)
      if (domainIds.length === 0) return { items: [], total: 0 }
    }
    if (filters.domainId) {
      // Com os dois filtros, vale a interseção.
      if (domainIds && !domainIds.includes(filters.domainId)) {
        return { items: [], total: 0 }
      }
      domainIds = [filters.domainId]
    }

    const where = {
      status: { in: filters.statuses },
      createdAt: { gte: filters.from, lte: filters.to },
      ...(domainIds ? { domainId: { in: domainIds } } : {}),
      ...(filters.origin ? { origin: filters.origin } : {}),
    }

    const [rows, total] = await Promise.all([
      prisma.thinkzapWidgetOutbox.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
      }),
      prisma.thinkzapWidgetOutbox.count({ where }),
    ])

    const names = await domainNames(rows.map(row => row.domainId))

    return {
      items: rows.map(row => ({
        ...mapRow(row),
        domainName: names.get(row.domainId) ?? null,
      })),
      total,
    }
  }

  /** Uma intenção com o nome do portal e o e-mail de quem a reprocessou por último. */
  async findFailureDetail(id: string): Promise<OutboxFailureDetail | null> {
    const row = await prisma.thinkzapWidgetOutbox.findUnique({ where: { id } })
    if (!row) return null

    const [names, reprocessedBy] = await Promise.all([
      domainNames([row.domainId]),
      row.lastReprocessedBy
        ? prisma.portalUser.findUnique({
            where: { id: row.lastReprocessedBy },
            select: { email: true },
          })
        : null,
    ])

    return {
      ...mapRow(row),
      domainName: names.get(row.domainId) ?? null,
      lastReprocessedByEmail: reprocessedBy?.email ?? null,
    }
  }

  /**
   * Devolve uma intenção que falhou para a fila, pelo portal admin.
   *
   * Condicional e atômico: só vira `PENDING` a row ainda sem marca de entrega e no
   * status aceito. Dois pedidos simultâneos resultam em **um** update — o outro vê
   * `false` e responde conflito, e o contato não recebe duas vezes.
   *
   * - `UNKNOWN` só com `allowUnknown`: pode ter saído, e reenviar arrisca duplicidade.
   * - `queueSeq` zerado: a posição antiga já saiu da fila FIFO da linha no Redis, e um
   *   seq ausente nunca ganharia a vez. Sem posição, o despacho a põe no fim da fila.
   * - `timelineNotifiedAt` zerado: o aviso do resultado novo tem que sair.
   * - `lastError` mantido: guarda a causa original até a próxima falha.
   */
  async requeueForReprocess(
    id: string,
    input: { portalUserId: string; allowUnknown: boolean },
  ): Promise<boolean> {
    const { count } = await prisma.thinkzapWidgetOutbox.updateMany({
      where: {
        id,
        providerMessageId: null,
        status: { in: input.allowUnknown ? ['FAILED', 'UNKNOWN'] : ['FAILED'] },
      },
      data: {
        status: 'PENDING',
        queueSeq: null,
        cadenceWaitUntil: null,
        timelineNotifiedAt: null,
        reprocessCount: { increment: 1 },
        lastReprocessedAt: new Date(),
        lastReprocessedBy: input.portalUserId,
      },
    })

    return count > 0
  }
}

async function domainNames(ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()

  const domains = await prisma.domain.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true },
  })

  return new Map(domains.map(domain => [domain.id, domain.name]))
}
