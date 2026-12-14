import type { InstallationLocaleRepository } from '@/modules/thinkzap/domain/ports/installation-locale.port'
import { DEFAULT_NOTICE_LOCALE } from '@/modules/thinkzap/domain/notices/notice-locale'
import { timelineNotices } from '@/modules/thinkzap/domain/notices/timeline-notices'
import type { OpenSendNotice } from '@/modules/thinkzap/application/open-send-notice'
import { Request, Response } from 'express'
import {
  robotTimelineAuthor,
  type RobotTimelineAuthor,
} from './robot-timeline-author'
import { GetDomainRepository } from '@/shared/domain/repositories/domain/get-domain.repository'
import { GetInstalledAppRepository } from '@/shared/domain/repositories/instaled-app/get-installed-app.repository'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import { SendNotification } from '@/shared/data/contracts/send-notification'
import { BitrixClient } from '@/shared/infra/clients/bitrix.client'
import { apiLogger } from '@/shared/infra/logger'
import { setLogContext } from '@/shared/infra/log-context'
import { EnqueueTemplateSendService } from '@/modules/thinkzap/application/enqueue-template-send.service'
import { ListWidgetTemplatesUseCase } from '@/modules/thinkzap/application/list-widget-templates'
import { resolveRobotTemplateBody } from '@/modules/thinkzap/application/resolve-robot-template-body'
import { resolveRobotButtonParameters } from '@/modules/thinkzap/application/resolve-robot-button-parameters'
import { resolveRobotHeaderImage } from '@/modules/thinkzap/application/resolve-robot-header-image'
import {
  bizprocEntityToPlacement,
  resolveRelatedDestinations,
} from '@/modules/thinkzap/application/related-destinations.resolver'
import { diagnoseFailedDestinations } from '@/modules/thinkzap/application/helpers/classify-robot-destination'
import { logThinkzapError } from '@/modules/thinkzap/errors/catalog'
import {
  BizprocDocument,
  parseBizprocDocumentId,
} from './bitrix-robot-webhook-handler.controller'

// Só enfileira no outbox (o worker retenta): um 500 transitório perderia mensagem paga.
// Recusa de negócio responde 200 com motivo na timeline: o Bitrix não retenta robô; 404 só sem domínio/app.
export class BitrixTemplateRobotWebhookHandlerController extends Controller {
  /**
   * Quem rodou o robô, para o comentário sair em nome dele. O controller é montado
   * por request (`adaptControllerFactory`), então o campo não é compartilhado.
   */
  private author: RobotTimelineAuthor = {}

  constructor(
    private readonly getDomain: GetDomainRepository,
    private readonly getApp: GetInstalledAppRepository,
    private readonly enqueueTemplateSend: EnqueueTemplateSendService,
    private readonly listTemplates: ListWidgetTemplatesUseCase,
    private readonly sendNotification: SendNotification,
    private readonly bitrix: BitrixClient,
    /** Idioma dos comentários de timeline. Ausente, português. */
    private readonly locales: InstallationLocaleRepository | null = null,
    /** Ausente, o disparo não abre aviso próprio: o worker cria um por row. */
    private readonly openSendNotice: OpenSendNotice | null = null,
  ) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const data = req.body as BitrixTemplateRobotWebhookRequest
    setLogContext({ domain: data.auth.domain })

    const domain = await this.getDomain.getDomain(data.auth.domain)
    if (!domain) {
      logThinkzapError(apiLogger, 'thinkzap.app.not_found', {
        app: 'thinkzap',
        source: 'bitrix',
        reason: 'domain',
      })
      return this.notFound(new Error('Domain not found'))
    }

    const app = await this.getApp.getByAppCodeAndDomainId(
      'crmthink.thinkzap',
      domain.id,
    )
    if (!app) {
      logThinkzapError(apiLogger, 'thinkzap.app.not_found', {
        app: 'thinkzap',
        source: 'bitrix',
        reason: 'app',
      })
      return this.notFound(new Error('App not found'))
    }

    const documentId = data.document_id[2]
    if (!documentId) {
      return this.badRequest(new Error('Document ID not found'))
    }

    // As recusas daqui em diante comentam na timeline, no idioma da instalação; o
    // status do que foi enfileirado sai no comentário do aviso de envio.
    const locale =
      (await this.locales?.byAppId(app.id)) ?? DEFAULT_NOTICE_LOCALE
    const notices = timelineNotices(locale).templateRobot
    this.author = robotTimelineAuthor(data.auth.user_id, locale)

    // null fora de entidade CRM: ainda envia ao destino manual, só sem timeline nem relacionados.
    const crmDocument = parseBizprocDocumentId(documentId)

    const subscriptionItemId = data.properties.connector?.trim()
    const templateName = data.properties.templateName?.trim()
    const language = data.properties.templateLanguage?.trim()

    if (!subscriptionItemId || !templateName || !language) {
      return this.refuse(crmDocument, notices.incomplete, {
        reason: 'incomplete-configuration',
      })
    }

    const scope = {
      subscriptionItemId,
      domainId: domain.id,
      appCode: app.appCodeId,
    }

    // Valida a linha antes de resolver destinatários, para não gastar leitura de contatos.
    let target
    try {
      target = await this.enqueueTemplateSend.resolveTarget(scope)
    } catch (error) {
      logThinkzapError(apiLogger, 'thinkzap.bitrix.template_robot_refused', {
        app: 'thinkzap',
        source: 'bitrix',
        subscriptionItemId,
        err: (error as Error).message,
      })

      return this.refuse(
        crmDocument,
        notices.lineCannotSend((error as Error).message),
        { reason: 'line-refused' },
      )
    }

    const recipients = await this.resolveRecipients(data, crmDocument)
    if (recipients.length === 0) {
      // Com o envio para relacionados, "nenhum" é a lista que veio vazia. Sem ele, o
      // destino chegou vazio: campo sem valor no documento, ou nunca configurado.
      if (isToggleOn(data.properties.sendToAllRelatedContacts)) {
        return this.refuse(crmDocument, notices.noRecipients, {
          reason: 'no-recipients',
        })
      }

      return this.refuse(crmDocument, notices.destinationEmpty, {
        reason: 'destination-empty',
      })
    }

    // Uma consulta ao catálogo por disparo, no máximo: corpo e botões dividem a mesma.
    let catalog: ReturnType<ListWidgetTemplatesUseCase['execute']> | undefined
    const lookup = (input: typeof scope) =>
      (catalog ??= this.listTemplates.execute(input))

    const templateBody = await resolveRobotTemplateBody(
      {
        ...scope,
        name: templateName,
        language,
        configuredBody: data.properties.templateBody ?? '',
      },
      lookup,
    )

    const bodyParameters = toParameterList(data.properties.templateParameters)

    let buttonParameters
    try {
      buttonParameters = await resolveRobotButtonParameters(
        {
          ...scope,
          name: templateName,
          language,
          values: toParameterList(data.properties.templateButtonParameters),
        },
        lookup,
      )
    } catch (error) {
      logThinkzapError(apiLogger, 'thinkzap.bitrix.template_robot_refused', {
        app: 'thinkzap',
        source: 'bitrix',
        subscriptionItemId,
        err: (error as Error).message,
      })

      return this.refuse(
        crmDocument,
        notices.lineCannotSend((error as Error).message),
        { reason: 'button-catalog-unavailable' },
      )
    }

    if ('missing' in buttonParameters) {
      return this.refuse(crmDocument, notices.missingButtonValues, {
        reason: 'missing-button-values',
      })
    }

    const headerImage = await resolveRobotHeaderImage(
      {
        ...scope,
        name: templateName,
        language,
        value: toParameterList(data.properties.templateHeaderImageUrl)[0] ?? '',
      },
      lookup,
    )
    if ('missing' in headerImage) {
      return this.refuse(crmDocument, notices.missingHeaderImage, {
        reason: 'missing-header-image',
      })
    }

    // Antes do laço: as rows precisam nascer ligadas ao aviso do disparo. A falha em
    // abri-lo não segura o envio.
    const notice = await this.openSendNotice?.({
      entity: crmDocument?.entity ?? '',
      entityId: crmDocument?.entityId ?? '',
      domainId: scope.domainId,
      appCode: scope.appCode,
      operatorBitrixUserId: this.author.authorBitrixUserId ?? null,
    }).catch(() => null)

    const queued: string[] = []
    const failedDestinations: string[] = []
    for (const destination of recipients) {
      try {
        const result = await this.enqueueTemplateSend.enqueue(target, {
          ...scope,
          destination,
          templateName,
          language,
          bodyParameters,
          buttonParameters,
          ...headerImage,
          templateBody,
          entity: crmDocument?.entity ?? '',
          entityId: crmDocument?.entityId ?? '',
          origin: 'ROBOT_TEMPLATE',
          operatorBitrixUserId: this.author.authorBitrixUserId,
          ...(notice && { sendNoticeId: notice.id }),
        })
        queued.push(result.destination)
      } catch (error) {
        // Falha de um destinatário (ex.: telefone inválido) não cancela os demais.
        failedDestinations.push(destination)
        logThinkzapError(
          apiLogger,
          'thinkzap.bitrix.template_robot_enqueue_failed',
          {
            app: 'thinkzap',
            source: 'bitrix',
            subscriptionItemId,
            destination,
            err: (error as Error).message,
          },
        )
      }
    }

    if (queued.length === 0) {
      // Destino que o Bitrix não resolveu tem causa e conserto próprios; o aviso genérico
      // só fica para telefone mal formado.
      const diagnosis = diagnoseFailedDestinations(failedDestinations)

      if (diagnosis?.kind === 'unresolved-token') {
        return this.refuse(
          crmDocument,
          notices.destinationUnresolved(diagnosis.value),
          { reason: 'destination-unresolved' },
        )
      }

      if (diagnosis?.kind === 'empty') {
        return this.refuse(crmDocument, notices.destinationEmpty, {
          reason: 'destination-empty',
        })
      }

      return this.refuse(crmDocument, notices.noValidRecipients, {
        reason: 'no-valid-recipients',
      })
    }

    await notice?.refresh().catch(() => undefined)

    return this.ok({ received: true, queued: queued.length })
  }

  private async refuse(
    document: BizprocDocument | null,
    message: string,
    context: Record<string, unknown>,
  ): Promise<httpResponse> {
    apiLogger.info(
      { app: 'thinkzap', source: 'bitrix', ...context },
      'template robot refused the run',
    )

    await this.comment(document, message)

    return this.ok({ received: true, queued: 0 })
  }

  private async comment(
    document: BizprocDocument | null,
    message: string,
  ): Promise<void> {
    if (!document) return

    try {
      await this.sendNotification.execute({
        contextId: document.entityId,
        entity: document.entity,
        ...this.author,
        message,
      })
    } catch (error) {
      // O aviso não é parte do envio: falhar aqui não vira erro de automação.
      logThinkzapError(
        apiLogger,
        'thinkzap.message.widget_send_notice_failed',
        { app: 'thinkzap', source: 'bitrix', err: error },
        { msg: 'falha ao comentar o desfecho do robô de template na timeline' },
      )
    }
  }

  // Alternância ligada ignora o destino manual; nasce desligada porque cada destinatário é template cobrado.
  private async resolveRecipients(
    data: BitrixTemplateRobotWebhookRequest,
    document: BizprocDocument | null,
  ): Promise<string[]> {
    if (isToggleOn(data.properties.sendToAllRelatedContacts)) {
      if (!document) return []

      const placement = bizprocEntityToPlacement(document.entity)
      if (!placement) return []

      try {
        const { destinations } = await resolveRelatedDestinations(
          this.bitrix,
          placement,
          document.entityId,
        )

        return [...new Set(destinations.map(destination => destination.phone))]
      } catch (error) {
        logThinkzapError(
          apiLogger,
          'thinkzap.message.related_destinations_failed',
          { app: 'thinkzap', source: 'bitrix', err: (error as Error).message },
        )
        return []
      }
    }

    const destination = data.properties.destination?.trim()
    return destination ? [destination] : []
  }
}

// Bitrix manda array, objeto indexado ou string crua; a ordem liga cada valor ao placeholder.
export function toParameterList(value: unknown): string[] {
  if (Array.isArray(value)) return (value as unknown[]).map(toParameterText)

  if (typeof value === 'string') return value ? [value] : []

  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([, item]) => toParameterText(item))
  }

  return []
}

// Valor aninhado vira vazio para `[object Object]` não chegar ao contato.
function toParameterText(item: unknown): string {
  if (typeof item === 'string') return item
  if (typeof item === 'number' || typeof item === 'boolean') return String(item)

  return ''
}

function isToggleOn(value: unknown): boolean {
  if (value === true) return true
  if (typeof value !== 'string') return false

  const normalized = value.trim().toUpperCase()
  return normalized === 'Y' || normalized === '1' || normalized === 'YES'
}

export interface BitrixTemplateRobotWebhookRequest {
  workflow_id: string
  code: string
  document_id: string[]
  document_type: string[]
  event_token: string
  properties: {
    /** Id do item de assinatura (a linha). */
    connector: string
    destination?: string
    sendToAllRelatedContacts?: string
    templateName: string
    templateLanguage: string
    /** Vazio cai no fallback de catálogo. */
    templateBody?: string
    /** Na ordem de aparição no corpo. */
    templateParameters?: string[] | Record<string, string> | string
    /** Na ordem dos botões dinâmicos do template. Ausente em robô anterior a eles. */
    templateButtonParameters?: string[] | Record<string, string> | string
    /** URL da imagem do cabeçalho. Ausente em robô anterior a ela. */
    templateHeaderImageUrl?: string | string[] | Record<string, string>
  }
  use_subscription: 'N' | 'Y'
  timeout_duration: string
  ts: string
  auth: {
    access_token: string
    expires: string
    expires_in: string
    scope: string
    domain: string
    server_endpoint: string
    status: 'L' | 'S' | 'E'
    client_endpoint: string
    member_id: string
    user_id: string
    refresh_token: string
    application_token: string
  }
}
