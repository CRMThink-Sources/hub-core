import { SendNoticeDeferredError } from '@/modules/thinkzap/domain/errors/send-notice-deferred.error'
import type { NoticeLocale } from '@/modules/thinkzap/domain/notices/notice-locale'
import { renderSendActivityLayout } from '@/modules/thinkzap/domain/notices/send-activity'
import {
  renderSendComment,
  type SendCommentInput,
} from '@/modules/thinkzap/domain/notices/send-comment'
import {
  timelineNotices,
  type SendRobotFileFailure,
  type SendRobotFilesResult,
} from '@/modules/thinkzap/domain/notices/timeline-notices'
import {
  isDelivered,
  isSettled,
  summarizeRecipients,
} from '@/modules/thinkzap/domain/send-notice'
import type {
  PrismaSendNoticeRepository,
  SendNoticeRecord,
} from '@/modules/thinkzap/infra/persistence/repositories/prisma-send-notice.repository'
import type {
  PrismaWidgetOutboxRepository,
  WidgetOutboxRecord,
} from '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository'
import { entityTypeIdFromWidgetEntity } from '@/modules/thinkzap/domain/template-variable-mapping'
import {
  ActivityRejectedError,
  type ConfigurableActivityPublisher,
} from '@/shared/data/contracts/send-activity'
import type {
  PublishedComment,
  SendNotificationInput,
  TimelineCommentPublisher,
} from '@/shared/data/contracts/send-notification'
import { bitrixRefusedUntil } from '@/shared/infra/bitrix-limits/limit-errors'
import { apiLogger } from '@/shared/infra/logger'
import {
  DAILY_LIMIT_FAILURE,
  isAutomationOrigin,
  MEDIA_EXPIRED_FAILURE,
} from './dispatch-widget-outbox-message'
import { describeSendFailure, toSendPart } from './helpers/send-failure'

export type RefreshSendCommentDeps = {
  notices: Pick<
    PrismaSendNoticeRepository,
    | 'findById'
    | 'claimComment'
    | 'releaseCommentClaim'
    | 'saveComment'
    | 'saveFromPhone'
  >
  outbox: Pick<PrismaWidgetOutboxRepository, 'findBySendNotice'>
  /** `null` = sem como falar com o Bitrix do portal (domínio removido). */
  publisher: (
    notice: SendNoticeRecord,
  ) => Promise<TimelineCommentPublisher | null>
  /**
   * A atividade configurável é o formato novo do aviso. `null` = não há como publicá-la
   * e o aviso sai como comentário, o formato antigo.
   */
  activities: (
    notice: SendNoticeRecord,
  ) => Promise<ConfigurableActivityPublisher | null>
  locale: (notice: SendNoticeRecord) => Promise<NoticeLocale>
  /** Telefone da linha, para o "De:". Vazio quando não se sabe. */
  fromPhone: (row: WidgetOutboxRecord) => Promise<string>
  /** ID do template na Meta, para o comentário. Vazio quando não se sabe (Z-API). */
  templateId: (row: WidgetOutboxRecord) => Promise<string>
  now: () => Date
}

/**
 * Lançado quando outra execução já reivindicou a publicação. O job tenta de novo, e
 * a próxima execução encontra o `commentId` e edita.
 */
export class SendCommentClaimLostError extends Error {
  constructor(noticeId: string) {
    super(
      `O comentário do aviso de envio ${noticeId} está sendo publicado por outra execução; a próxima tentativa edita o comentário publicado.`,
    )
    this.name = 'SendCommentClaimLostError'
  }
}

/**
 * Idade a partir da qual uma reivindicação sem `commentId` é dada como encerrada: a
 * publicação (timeout do cliente mais as retentativas por intensidade) termina bem
 * antes disso. Depois dela, a reivindicação é de uma publicação ambígua que não será
 * repetida, e lançar só encheria o log de erro e o Redis de jobs falhos.
 */
const STALE_CLAIM_MS = 2 * 60_000

/**
 * O Bitrix recusou sem executar (pausa ou limite): vira o adiamento do job. Outro
 * erro sobe como está.
 */
function deferIfRefused(
  error: unknown,
  noticeId: string,
  deps: RefreshSendCommentDeps,
): never {
  const untilMs = bitrixRefusedUntil(error, deps.now().getTime())
  if (untilMs === null) throw error
  throw new SendNoticeDeferredError(noticeId, untilMs, error)
}

type RobotMeta = {
  fromPhone?: unknown
  failedFiles?: unknown
}

function stringField(
  meta: Record<string, unknown> | null,
  key: string,
): string | null {
  const value = meta?.[key]
  return typeof value === 'string' ? value : null
}

const FILE_FAILURES: readonly string[] = [
  'unavailable',
  'too_large',
  'send_failed',
]

/** Os arquivos que nem saíram do Bitrix, gravados no `dispatchMeta` do robô. */
function robotFailedFiles(
  meta: RobotMeta | null,
): { name: string; reason: SendRobotFileFailure }[] {
  if (!Array.isArray(meta?.failedFiles)) return []
  return meta.failedFiles.flatMap(item => {
    const file = (item ?? {}) as { name?: unknown; reason?: unknown }
    return typeof file.name === 'string' &&
      typeof file.reason === 'string' &&
      FILE_FAILURES.includes(file.reason)
      ? [{ name: file.name, reason: file.reason as SendRobotFileFailure }]
      : []
  })
}

/**
 * Arquivos enviados e não enviados, como `settle-robot-message-group.ts`: aceito para
 * algum destinatário é enviado; recusado pelo limite diário não entra em lista
 * nenhuma, porque o destinatário já mostra o motivo. Parte na fila ou sem confirmação
 * também fica de fora: dizer "não enviado" ali convidaria a reenviar.
 */
function filesOf(
  rows: WidgetOutboxRecord[],
  first: WidgetOutboxRecord,
): SendRobotFilesResult | undefined {
  const robot = first.origin === 'ROBOT_MESSAGE'
  const meta = robot ? (first.dispatchMeta as RobotMeta | null) : null
  const media = rows.filter(row => row.kind === 'MEDIA' && row.fileName)
  const requested = robot && Number(first.dispatchMeta?.requestedFiles) > 0
  if (media.length === 0 && !requested) return undefined

  const accepted = new Set<string>()
  const failedReason = new Map<string, SendRobotFileFailure>()
  for (const row of media) {
    const name = row.fileName as string
    // Recusa registrada depois de entregue/lido não desfaz a chegada do arquivo.
    if (row.status === 'SENT' && (row.rejectedAt === null || isDelivered(row)))
      accepted.add(name)
    else if (row.status === 'FAILED' && row.lastError !== DAILY_LIMIT_FAILURE) {
      failedReason.set(
        name,
        row.lastError === MEDIA_EXPIRED_FAILURE ? 'unavailable' : 'send_failed',
      )
    } else if (row.rejectedAt !== null && !failedReason.has(name)) {
      failedReason.set(name, 'send_failed')
    }
  }

  const failed = robotFailedFiles(meta)
  const sent: string[] = []
  for (const name of new Set(media.map(row => row.fileName as string))) {
    const reason = failedReason.get(name)
    if (accepted.has(name)) sent.push(name)
    else if (reason) failed.push({ name, reason })
  }

  return { sent, failed }
}

function kindOf(row: WidgetOutboxRecord): SendCommentInput['kind'] {
  if (row.kind === 'TEMPLATE') return 'template'
  if (row.kind === 'INTERACTIVE_BUTTON') return 'buttons'
  return 'message'
}

/**
 * O "De:" do comentário. A consulta à linha sai uma vez só: o resultado fica no
 * aviso, e as edições seguintes não voltam ao provider.
 */
async function resolveFromPhone(
  notice: SendNoticeRecord,
  first: WidgetOutboxRecord,
  deps: RefreshSendCommentDeps,
): Promise<string> {
  if (notice.fromPhone) return notice.fromPhone

  const fromMeta = stringField(first.dispatchMeta, 'fromPhone')
  if (fromMeta) return fromMeta

  const phone = await deps.fromPhone(first).catch(() => '')
  if (phone) await deps.notices.saveFromPhone(notice.id, phone)
  return phone
}

function buildInput(
  rows: WidgetOutboxRecord[],
  locale: NoticeLocale,
  fromPhone: string,
  templateId: string,
): SendCommentInput {
  const first = rows.find(row => row.partIndex === 0) ?? rows[0]!
  const kind = kindOf(first)

  return {
    locale,
    kind,
    automation: isAutomationOrigin(first.origin),
    fromPhone,
    ...(kind === 'template' && {
      template: {
        name: first.templateName ?? '',
        language: first.templateLanguage ?? '',
        ...(templateId && { templateId }),
      },
    }),
    text: stringField(first.dispatchMeta, 'message') ?? first.text,
    recipients: summarizeRecipients(rows.map(toSendPart)),
    files: filesOf(rows, first),
    describeFailure: describeSendFailure(locale),
  }
}

/**
 * O `commentId` de um aviso guarda a atividade com este prefixo; sem ele, é o
 * comentário de timeline dos avisos anteriores, que continuam sendo editados como
 * comentário até terminarem.
 */
const ACTIVITY_PREFIX = 'activity:'

const isActivityId = (commentId: string) =>
  commentId.startsWith(ACTIVITY_PREFIX)
const activityIdOf = (commentId: string) =>
  commentId.slice(ACTIVITY_PREFIX.length)

/** Quem executou a ação: o Bitrix pede o id numérico, e id inválido é ignorado. */
function responsibleOf(notice: SendNoticeRecord): number | undefined {
  const id = Number(notice.operatorBitrixUserId)
  return Number.isInteger(id) && id > 0 ? id : undefined
}

/**
 * Publica ou edita o comentário de status de um disparo acompanhado. O comentário é
 * remontado inteiro a partir das rows, então rodar de novo só repete o mesmo texto.
 *
 * A publicação é **no máximo uma vez**: `crm.timeline.comment.add` não é idempotente,
 * e uma falha ambígua pode ter gravado o comentário. Por isso `publish` nulo não é
 * repetido, e um aviso reivindicado há mais de `STALE_CLAIM_MS` sem `commentId` fica
 * sem comentário, de propósito. A única devolução da reivindicação é a recusa em que
 * o Bitrix com certeza não gravou (pausa ou limite): aí o job é adiado e publica
 * depois. Editar é idempotente: a falha sobe e o job tenta de novo, e a pausa adia.
 */
export async function refreshSendComment(
  noticeId: string,
  deps: RefreshSendCommentDeps,
): Promise<void> {
  const notice = await deps.notices.findById(noticeId)
  if (!notice || !notice.entity || !notice.entityId) return

  const rows = await deps.outbox.findBySendNotice(noticeId)
  if (rows.length === 0) return

  const { commentId } = notice
  if (!commentId && !notice.eager && !isSettled(rows.map(toSendPart))) return

  const publisher = await deps.publisher(notice)
  if (!publisher) {
    apiLogger.warn(
      { app: 'thinkzap', noticeId },
      'Aviso de envio sem cliente Bitrix: comentário não publicado',
    )
    return
  }

  const locale = await deps.locale(notice)
  const first = rows.find(row => row.partIndex === 0) ?? rows[0]!
  const fromPhone = await resolveFromPhone(notice, first, deps)
  // Só o template leva o ID; falha na leitura não impede o comentário.
  const templateId =
    kindOf(first) === 'template'
      ? await deps.templateId(first).catch((err: unknown) => {
          apiLogger.warn(
            { app: 'thinkzap', noticeId, err },
            'Comentário de template sem Template ID: falha ao consultar o catálogo',
          )
          return ''
        })
      : ''

  const author: Pick<
    SendNotificationInput,
    'authorBitrixUserId' | 'senderLine'
  > = notice.operatorBitrixUserId
    ? {
        authorBitrixUserId: notice.operatorBitrixUserId,
        senderLine: timelineNotices(locale).sentBy,
      }
    : {}
  const target = { contextId: notice.entityId, entity: notice.entity }

  // Relidas logo antes de escrever: uma execução mais lenta não pode gravar por
  // cima um status mais velho do que o que a fila já tem. E antes da reivindicação,
  // que é única: uma falha aqui não pode gastá-la sem chegar ao Bitrix.
  const latest = await deps.outbox.findBySendNotice(noticeId)
  const input = buildInput(
    latest.length > 0 ? latest : rows,
    locale,
    fromPhone,
    templateId,
  )
  const message = renderSendComment(input)

  if (commentId && isActivityId(commentId)) {
    const activities = await deps.activities(notice)
    if (!activities) {
      apiLogger.warn(
        { app: 'thinkzap', noticeId, commentId },
        'Aviso de envio sem cliente Bitrix para a atividade: não foi atualizada',
      )
      return
    }

    const updated = await activities
      .update({
        activityId: activityIdOf(commentId),
        responsibleId: responsibleOf(notice),
        layout: renderSendActivityLayout(input),
      })
      .catch((error: unknown) => deferIfRefused(error, noticeId, deps))
    if (!updated) {
      apiLogger.warn(
        { app: 'thinkzap', noticeId, commentId },
        'Atividade do aviso de envio não existe mais no Bitrix; não será recriada',
      )
    }
    return
  }

  if (commentId) {
    const updated = await publisher
      .update({
        ...target,
        ...author,
        message,
        commentId,
        asAuthor: notice.commentAsAuthor,
      })
      .catch((error: unknown) => deferIfRefused(error, noticeId, deps))
    if (!updated) {
      apiLogger.warn(
        { app: 'thinkzap', noticeId, commentId },
        'Comentário do aviso de envio não existe mais no Bitrix; não será recriado',
      )
    }
    return
  }

  const claimed = await deps.notices.claimComment(noticeId, deps.now())
  if (!claimed) {
    // A data é a lida no começo: se outra execução reivindicou depois disso, ela
    // ainda é nula aqui e conta como recente.
    const claimedAt = notice.commentClaimedAt?.getTime()
    if (
      claimedAt !== undefined &&
      deps.now().getTime() - claimedAt >= STALE_CLAIM_MS
    ) {
      apiLogger.warn(
        { app: 'thinkzap', noticeId, claimedAt: notice.commentClaimedAt },
        'Comentário do aviso de envio reivindicado sem publicação confirmada; não será publicado',
      )
      return
    }
    throw new SendCommentClaimLostError(noticeId)
  }

  let published: PublishedComment | null
  try {
    published = await publishNew({
      notice,
      input,
      message,
      commentPublisher: publisher,
      comment: { ...target, ...author },
      deps,
    })
  } catch (error) {
    // Só a recusa sem gravação devolve a reivindicação; outro erro a mantém, porque
    // não se sabe se o comentário saiu.
    if (bitrixRefusedUntil(error, deps.now().getTime()) !== null) {
      await deps.notices.releaseCommentClaim(noticeId)
    }
    return deferIfRefused(error, noticeId, deps)
  }
  if (!published) {
    apiLogger.warn(
      { app: 'thinkzap', noticeId },
      'Aviso de envio não publicado; não será repetido para não duplicar',
    )
    return
  }

  await saveCommentWithRetry(noticeId, published, deps)
}

/**
 * Primeira publicação: a atividade, e o comentário quando ela não é possível. O
 * comentário só entra quando o Bitrix **recusou** a atividade (`ActivityRejectedError`,
 * nada foi gravado) ou quando o registro não é de um tipo que a atividade aceita;
 * falha ambígua devolve `null`, como no comentário, para não duplicar.
 */
async function publishNew(params: {
  notice: SendNoticeRecord
  input: SendCommentInput
  message: string
  commentPublisher: TimelineCommentPublisher
  comment: Pick<
    SendNotificationInput,
    'contextId' | 'entity' | 'authorBitrixUserId' | 'senderLine'
  >
  deps: RefreshSendCommentDeps
}): Promise<PublishedComment | null> {
  const { notice, input, message, commentPublisher, comment, deps } = params

  const ownerTypeId = entityTypeIdFromWidgetEntity(notice.entity)
  const ownerId = Number(notice.entityId)
  const activities =
    ownerTypeId !== null && Number.isInteger(ownerId) && ownerId > 0
      ? await deps.activities(notice)
      : null

  if (activities && ownerTypeId !== null) {
    try {
      const activity = await activities.publish({
        ownerTypeId,
        ownerId,
        responsibleId: responsibleOf(notice),
        layout: renderSendActivityLayout(input),
      })
      return activity
        ? {
            commentId: `${ACTIVITY_PREFIX}${activity.activityId}`,
            asAuthor: false,
          }
        : null
    } catch (error) {
      if (!(error instanceof ActivityRejectedError)) throw error
      apiLogger.warn(
        { app: 'thinkzap', noticeId: notice.id, err: error },
        'Bitrix recusou a atividade do aviso de envio: publicando como comentário',
      )
    }
  }

  return commentPublisher.publish({ ...comment, message })
}

const SAVE_COMMENT_ATTEMPTS = 3

/**
 * Sem o `commentId` gravado o comentário publicado nunca mais é editado, e a
 * reivindicação impede publicar outro. Gravar é idempotente, então vale insistir
 * aqui mesmo; esgotado, o id vai ao log para não se perder.
 */
async function saveCommentWithRetry(
  noticeId: string,
  published: PublishedComment,
  deps: RefreshSendCommentDeps,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await deps.notices.saveComment(noticeId, published)
      return
    } catch (err) {
      if (attempt >= SAVE_COMMENT_ATTEMPTS) {
        apiLogger.error(
          {
            app: 'thinkzap',
            noticeId,
            commentId: published.commentId,
            asAuthor: published.asAuthor,
            err,
          },
          'Comentário do aviso de envio publicado, mas o id não foi gravado: ele não será mais atualizado',
        )
        throw err
      }
    }
  }
}
