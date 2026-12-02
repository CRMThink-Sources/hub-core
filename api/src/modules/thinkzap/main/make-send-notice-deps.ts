import { env } from '@/config/env'
import { makeGetAplicationContext } from '@/modules/application/main/make-get-aplication-context'
import { resolveTemplateLine } from '@/modules/thinkzap/application/helpers/resolve-template-context'
import type { NotifySendFailuresDeps } from '@/modules/thinkzap/application/notify-send-failures'
import {
  openSendNotice,
  type OpenSendNotice,
} from '@/modules/thinkzap/application/open-send-notice'
import { publishSendState } from '@/modules/thinkzap/application/publish-send-state'
import type { RefreshSendCommentDeps } from '@/modules/thinkzap/application/refresh-send-comment'
import { hubMessageConnectorLabel } from '@/modules/thinkzap/domain/hubmessage-connector-label'
import { THINKZAP_ACTIVITY_BRAND } from '@/modules/thinkzap/infra/bitrix/thinkzap-timeline-brand'
import { HubMessageClient } from '@/modules/thinkzap/infra/clients/hubmessage.client'
import { ZApiClient } from '@/modules/thinkzap/infra/clients/z-api.client'
import { HubMessageConnectorProvider } from '@/modules/thinkzap/infra/providers/hubmessage-connector-provider'
import { PrismaInstanceRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-instance.repository'
import {
  PrismaSendNoticeRepository,
  type SendNoticeRecord,
} from '@/modules/thinkzap/infra/persistence/repositories/prisma-send-notice.repository'
import {
  PrismaWidgetOutboxRepository,
  type WidgetOutboxRecord,
} from '@/modules/thinkzap/infra/persistence/repositories/prisma-widget-outbox.repository'
import { makeInstallationLocaleRepository } from '@/modules/thinkzap/main/make-installation-locale'
import { makeTimelineNotifier } from '@/modules/thinkzap/main/make-timeline-notifier'
import { enqueueSendNotice } from '@/queue/thinkzap-send-notices.queue'
import { BitrixConfigurableActivityService } from '@/shared/application/bitrix-configurable-activity.service'
import { apiLogger } from '@/shared/infra/logger'
import { PrismaDomainRepository } from '@/shared/infra/persistence/repositories/prisma-domain.repository'
import { makeBitrixClientByDomainAndAppCoode } from '@/shared/main/make-bitrix-client'

/** Agenda o aviso de uma row que mudou de estado. Nunca lança. */
export function makePublishSendState(): (outboxId: string) => Promise<void> {
  const deps = {
    outbox: new PrismaWidgetOutboxRepository(),
    notices: new PrismaSendNoticeRepository(),
    enqueue: enqueueSendNotice,
  }

  return outboxId => publishSendState(outboxId, deps)
}

/** Abre o aviso de um disparo dos robôs de template e de botões. Nunca lança. */
export function makeOpenSendNotice(): OpenSendNotice {
  const deps = {
    notices: new PrismaSendNoticeRepository(),
    enqueue: enqueueSendNotice,
  }

  return input => openSendNotice(input, deps)
}

/** Cliente por domínio/app code: no worker não há `req`. Domínio removido = `null`. */
async function bitrixOf(notice: SendNoticeRecord) {
  const domain = await new PrismaDomainRepository().getDomainById(
    notice.domainId,
  )
  if (!domain) return null

  const bitrix = await makeBitrixClientByDomainAndAppCoode(
    domain.name,
    notice.appCode,
  )
  return { bitrix, domainName: domain.name }
}

const localeOf = (notice: SendNoticeRecord) =>
  makeInstallationLocaleRepository().byInstallation(
    notice.domainId,
    notice.appCode,
  )

/**
 * O número da linha que enviou. A instância é achada pelo `instanceId` da row (a chave primária de `Instance`), que
 * na Z-API é a instância e na linha oficial é o canal (as duas colunas guardam o
 * canal). Na oficial o número vem do canal na HubMessage (`phoneNumberConnected`);
 * sem ele, cai no rótulo gravado do conector.
 */
async function lineFromPhone(row: WidgetOutboxRecord): Promise<string> {
  const instance = await new PrismaInstanceRepository().getInstance(
    row.instanceId,
  )
  if (!instance) return ''

  if (instance.zApiToken) {
    const phone = await new ZApiClient(
      env.zApi.partnerToken,
      env.zApi.clientToken,
    ).getPhoneData(instance.instanceId, instance.zApiToken)
    return phone?.phone ?? ''
  }

  if (!instance.channelId) return ''

  const provider = new HubMessageConnectorProvider(
    new HubMessageClient({
      baseUrl: env.hubMessage.baseUrl,
      token: env.hubMessage.secretKey,
    }),
    { webhookUrl: env.hubMessage.webhookUrl },
  )
  const phone = await provider.getChannelPhone({
    instanceId: instance.instanceId,
    channelId: instance.channelId,
  })

  return phone ?? hubMessageConnectorLabel(instance)
}

/**
 * O ID do template na Meta, para o comentário. O envio só guarda nome e idioma, então
 * o ID sai do catálogo da WABA da linha (uma consulta por atualização do comentário).
 *
 * A WABA vem do item da assinatura, a mesma fonte do envio e da listagem de templates
 * (`resolveTemplateLine`), e não de `Instance.wabaId`: a âncora só copia a WABA ao ser
 * criada e pode ficar com a conta antiga, o que faz o catálogo não ter o template que
 * acabou de sair. Vazio na Z-API, sem WABA ou com o template fora do catálogo.
 */
async function lineTemplateId(row: WidgetOutboxRecord): Promise<string> {
  if (!row.templateName) return ''

  const { wabaId } = await resolveTemplateLine(
    {
      subscriptionItemId: row.subscriptionItemId,
      domainId: row.domainId,
      appCode: row.appCode,
    },
    { getAplicationContext: makeGetAplicationContext() },
  )

  const { data } = await new HubMessageClient({
    baseUrl: env.hubMessage.baseUrl,
    token: env.hubMessage.secretKey,
  }).listTemplates(wabaId)

  const match = data.find(
    template =>
      template.name === row.templateName &&
      template.language === row.templateLanguage,
  )
  if (!match) {
    // Nome ou idioma divergente do catálogo: o log traz o que o catálogo tem sob esse
    // nome para o diagnóstico.
    apiLogger.warn(
      {
        app: 'thinkzap',
        wabaId,
        templateName: row.templateName,
        templateLanguage: row.templateLanguage,
        sameName: data
          .filter(template => template.name === row.templateName)
          .map(template => template.language),
        catalogSize: data.length,
      },
      'Comentário de template sem Template ID: template não encontrado no catálogo da WABA',
    )
  }

  return match?.id ?? ''
}

export function makeRefreshSendCommentDeps(): RefreshSendCommentDeps {
  return {
    notices: new PrismaSendNoticeRepository(),
    outbox: new PrismaWidgetOutboxRepository(),
    publisher: async notice => {
      const client = await bitrixOf(notice)
      return client
        ? makeTimelineNotifier(client.bitrix, client.domainName)
        : null
    },
    // O aviso novo é a atividade configurável, com o executor como responsável.
    activities: async notice => {
      const client = await bitrixOf(notice)
      return client
        ? new BitrixConfigurableActivityService(
            client.bitrix,
            client.domainName,
            THINKZAP_ACTIVITY_BRAND,
          )
        : null
    },
    locale: localeOf,
    fromPhone: lineFromPhone,
    templateId: lineTemplateId,
    now: () => new Date(),
  }
}

export function makeNotifySendFailuresDeps(): NotifySendFailuresDeps {
  return {
    notices: new PrismaSendNoticeRepository(),
    outbox: new PrismaWidgetOutboxRepository(),
    bitrix: async notice => (await bitrixOf(notice))?.bitrix ?? null,
    locale: localeOf,
    now: () => new Date(),
  }
}
