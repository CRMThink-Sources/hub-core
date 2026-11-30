import { CampaignNotFoundError } from '@/modules/thinkzap/domain/errors/campaign-not-found.error'
import type { CampaignReader } from '@/modules/thinkzap/domain/ports/campaign-reader.port'
import type { InstallationLocaleRepository } from '@/modules/thinkzap/domain/ports/installation-locale.port'
import type { SendLineCatalog } from '@/modules/thinkzap/domain/ports/send-list-lookups.port'
import { SEND_HISTORY_MAX_DAYS } from '@/modules/thinkzap/domain/send-list-filters'
import {
  describeFailureGroup,
  presentCounts,
  templateOfSender,
  type CampaignProgress,
  type CampaignTemplate,
} from '@/modules/thinkzap/application/helpers/campaign-view'

export type GetCampaignInput = {
  /** O id do lote. */
  batchId: string
  /** Identidade do token; nunca da query string. */
  domainId: string
  appCode: string
}

export type CampaignDetail = {
  id: string
  startedAt: string
  lastAt: string
  line: { id: string; name: string }
  template: CampaignTemplate | null
  progress: CampaignProgress
  /** Do mais frequente ao menos frequente; vazio quando nada falhou. */
  failureReasons: { code: string | null; reason: string; count: number }[]
  retentionDays: number
}

/**
 * O detalhe de uma campanha: o andamento e o ranking dos motivos de falha, com o texto
 * traduzido no idioma da instalação e as mesmas frases do comentário do CRM.
 *
 * Qualquer negação (inexistente, de outra instalação, vencida) vira o mesmo
 * `CampaignNotFoundError`, sem revelar que a campanha existe.
 */
export class GetCampaign {
  constructor(
    private readonly campaigns: CampaignReader,
    private readonly locales: InstallationLocaleRepository,
    private readonly lines: SendLineCatalog,
    private readonly retentionDays: number = SEND_HISTORY_MAX_DAYS,
  ) {}

  async execute(input: GetCampaignInput): Promise<CampaignDetail> {
    const scope = { domainId: input.domainId, appCode: input.appCode }

    const batch = await this.campaigns.findBatch(input.batchId, scope)
    if (!batch) throw new CampaignNotFoundError()

    const [reasons, locale, catalog] = await Promise.all([
      batch.counts.failed > 0
        ? this.campaigns.listFailureReasons(input.batchId, scope)
        : Promise.resolve([]),
      this.locales.byInstallation(input.domainId, input.appCode),
      this.listCatalog(input.domainId, input.appCode),
    ])

    const lineName =
      catalog.find(line => line.id === batch.subscriptionItemId)?.name ??
      batch.subscriptionItemId

    return {
      id: batch.batchId,
      startedAt: batch.startedAt.toISOString(),
      lastAt: batch.lastAt.toISOString(),
      line: { id: batch.subscriptionItemId, name: lineName },
      template: templateOfSender(batch.smsSenderCode),
      progress: presentCounts(batch.counts),
      failureReasons: reasons.map(group => ({
        code: group.code,
        reason: describeFailureGroup(group, locale),
        count: group.count,
      })),
      retentionDays: this.retentionDays,
    }
  }

  /** Melhor esforço: sem o catálogo a tela mostra o id da linha como nome. */
  private async listCatalog(domainId: string, appCode: string) {
    try {
      return await this.lines.listLines({ domainId, appCode })
    } catch {
      return []
    }
  }
}
