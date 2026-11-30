import { env } from '@/config/env'
import { makeGetAplicationContext } from '@/modules/application/main/make-get-aplication-context'
import { GetCampaign } from '@/modules/thinkzap/application/get-campaign'
import { ListCampaignRecipients } from '@/modules/thinkzap/application/list-campaign-recipients'
import { ListCampaigns } from '@/modules/thinkzap/application/list-campaigns'
import { effectiveSendHistoryDays } from '@/modules/thinkzap/domain/send-list-filters'
import { ContextSendLineCatalog } from '@/modules/thinkzap/infra/adapters/context-send-line-catalog.adapter'
import { PrismaCampaignRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-campaign.repository'
import { makeInstallationLocaleRepository } from '@/modules/thinkzap/main/make-installation-locale'
import {
  GetCampaignController,
  ListCampaignRecipientsController,
  ListCampaignsController,
} from '@/modules/thinkzap/presentation/controllers/campaigns.controllers'
import type { Controller } from '@/shared/presentation/controller'

/**
 * As dependências comuns das três rotas da aba Campanhas. Sem cliente Bitrix: a aba
 * só lê o outbox e o nome das linhas (contexto da instalação), então uma falha do
 * Bitrix não derruba a tela.
 */
function makeCampaignLookups() {
  const historyDays = effectiveSendHistoryDays(env.thinkzapSendHistoryDays)
  return {
    historyDays,
    campaigns: new PrismaCampaignRepository(() => new Date(), historyDays),
    locales: makeInstallationLocaleRepository(),
    lines: new ContextSendLineCatalog(makeGetAplicationContext()),
  }
}

export const makeListCampaignsController = (): Controller => {
  const { campaigns, lines, historyDays } = makeCampaignLookups()
  return new ListCampaignsController(
    new ListCampaigns(
      campaigns,
      lines,
      historyDays,
      env.thinkzapCampaignBatchWindowMinutes,
    ),
    () => new Date(),
    historyDays,
  )
}

export const makeGetCampaignController = (): Controller => {
  const { campaigns, locales, lines, historyDays } = makeCampaignLookups()
  return new GetCampaignController(
    new GetCampaign(campaigns, locales, lines, historyDays),
  )
}

export const makeListCampaignRecipientsController = (): Controller => {
  const { campaigns, locales } = makeCampaignLookups()
  return new ListCampaignRecipientsController(
    new ListCampaignRecipients(campaigns, locales),
  )
}
