import type { CampaignListFilters } from '@/modules/thinkzap/domain/campaign-list-filters'
import type { CampaignReader } from '@/modules/thinkzap/domain/ports/campaign-reader.port'
import type { SendLineCatalog } from '@/modules/thinkzap/domain/ports/send-list-lookups.port'
import { SEND_HISTORY_MAX_DAYS } from '@/modules/thinkzap/domain/send-list-filters'
import {
  presentCounts,
  templateOfSender,
  type CampaignProgress,
  type CampaignTemplate,
} from '@/modules/thinkzap/application/helpers/campaign-view'

export type ListCampaignsInput = {
  /** Já normalizados por `normalizeCampaignListFilters`. */
  filters: CampaignListFilters
  /** Identidade do token; nunca da query string. */
  domainId: string
  appCode: string
}

export type CampaignListEntry = {
  /** O id do lote: o que o detalhe recebe. */
  id: string
  startedAt: string
  lastAt: string
  line: { id: string; name: string }
  /** `null` em campanha por linha Z-API (texto livre, sem template). */
  template: CampaignTemplate | null
  progress: CampaignProgress
}

export type ListCampaignsOutput = {
  items: CampaignListEntry[]
  total: number
  page: number
  limit: number
  retentionDays: number
  /** A janela que agrupa os destinatários, para a tela explicar o agrupamento. */
  batchWindowMinutes: number
  /** Opções do filtro de linha. */
  lines: { id: string; name: string }[]
}

/**
 * A lista da aba Campanhas: uma linha por campanha, com o andamento.
 *
 * A aba é do administrador, e quem garante isso é a rota; aqui só se aplica a
 * instalação do token. Nada que identifique pessoa ou mensagem (telefone, texto) passa
 * por este caso de uso: a lista traz só contagens.
 */
export class ListCampaigns {
  constructor(
    private readonly campaigns: CampaignReader,
    private readonly lines: SendLineCatalog,
    /** Dias de histórico efetivos (`effectiveSendHistoryDays`), devolvidos à tela. */
    private readonly retentionDays: number = SEND_HISTORY_MAX_DAYS,
    private readonly batchWindowMinutes: number = 30,
  ) {}

  async execute(input: ListCampaignsInput): Promise<ListCampaignsOutput> {
    const { filters } = input
    const scope = { domainId: input.domainId, appCode: input.appCode }

    const [page, lineIds, catalog] = await Promise.all([
      this.campaigns.listBatches(filters, scope),
      this.campaigns.listLineIds(scope),
      this.listCatalog(input.domainId, input.appCode),
    ])

    const lineNames = new Map(catalog.map(line => [line.id, line.name]))
    const nameOfLine = (id: string) => lineNames.get(id) ?? id

    const items = page.items.map<CampaignListEntry>(batch => ({
      id: batch.batchId,
      startedAt: batch.startedAt.toISOString(),
      lastAt: batch.lastAt.toISOString(),
      line: {
        id: batch.subscriptionItemId,
        name: nameOfLine(batch.subscriptionItemId),
      },
      template: templateOfSender(batch.smsSenderCode),
      progress: presentCounts(batch.counts),
    }))

    return {
      items,
      total: page.total,
      page: filters.page,
      limit: filters.limit,
      retentionDays: this.retentionDays,
      batchWindowMinutes: this.batchWindowMinutes,
      lines: lineIds
        .map(id => ({ id, name: nameOfLine(id) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }
  }

  /** Melhor esforço: sem o catálogo a lista mostra o id da linha como nome. */
  private async listCatalog(domainId: string, appCode: string) {
    try {
      return await this.lines.listLines({ domainId, appCode })
    } catch {
      return []
    }
  }
}
