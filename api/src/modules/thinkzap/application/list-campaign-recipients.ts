import type { CampaignRecipientFilters } from '@/modules/thinkzap/domain/campaign-list-filters'
import { CampaignNotFoundError } from '@/modules/thinkzap/domain/errors/campaign-not-found.error'
import type { CampaignReader } from '@/modules/thinkzap/domain/ports/campaign-reader.port'
import type { InstallationLocaleRepository } from '@/modules/thinkzap/domain/ports/installation-locale.port'
import type { RecipientState } from '@/modules/thinkzap/domain/send-notice'
import { describePart } from '@/modules/thinkzap/application/helpers/send-view'

export type ListCampaignRecipientsInput = {
  batchId: string
  /** Já normalizados por `normalizeCampaignRecipientFilters`. */
  filters: CampaignRecipientFilters
  /** Identidade do token; nunca da query string. */
  domainId: string
  appCode: string
}

export type CampaignRecipientEntry = {
  id: string
  createdAt: string
  /** Telefone completo: só o administrador chega aqui, e nada disto vai para log. */
  destination: string
  status: RecipientState
  /** Só em estado de falha ou sem confirmação; já traduzido, nunca vazio. */
  failureReason: string | null
  timestamps: {
    deliveredAt: string | null
    readAt: string | null
    rejectedAt: string | null
  }
}

export type ListCampaignRecipientsOutput = {
  items: CampaignRecipientEntry[]
  total: number
  page: number
  limit: number
}

const iso = (date: Date | null): string | null => date?.toISOString() ?? null

/**
 * Os destinatários de uma campanha, com o estado e o motivo de cada um.
 *
 * O filtro de estado já foi aplicado no SQL; aqui o estado mostrado é recalculado por
 * `summarizeRecipients` (via `describePart`), a fonte da verdade, e **não** se filtra de
 * novo em memória, porque isso quebraria o `total` e a paginação.
 *
 * Telefone e texto da mensagem nunca vão para log.
 */
export class ListCampaignRecipients {
  constructor(
    private readonly campaigns: CampaignReader,
    private readonly locales: InstallationLocaleRepository,
  ) {}

  async execute(
    input: ListCampaignRecipientsInput,
  ): Promise<ListCampaignRecipientsOutput> {
    const scope = { domainId: input.domainId, appCode: input.appCode }

    const [batch, page, locale] = await Promise.all([
      this.campaigns.findBatch(input.batchId, scope),
      this.campaigns.listRecipients(input.batchId, input.filters, scope),
      this.locales.byInstallation(input.domainId, input.appCode),
    ])
    // Lote inexistente, de outra instalação ou vencido: o mesmo 404 para todos.
    if (!batch) throw new CampaignNotFoundError()

    return {
      items: page.items.map<CampaignRecipientEntry>(row => {
        const { status, failureReason } = describePart(row, locale)
        return {
          id: row.id,
          createdAt: row.createdAt.toISOString(),
          destination: row.destination,
          status,
          failureReason,
          timestamps: {
            deliveredAt: iso(row.deliveredAt),
            readAt: iso(row.readAt),
            rejectedAt: iso(row.rejectedAt),
          },
        }
      }),
      total: page.total,
      page: input.filters.page,
      limit: input.filters.limit,
    }
  }
}
