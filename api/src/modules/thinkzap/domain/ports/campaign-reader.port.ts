import type {
  CampaignListFilters,
  CampaignRecipientFilters,
} from '@/modules/thinkzap/domain/campaign-list-filters'
import type {
  CampaignBatchPage,
  CampaignBatchSummary,
  CampaignFailureReason,
  CampaignRecipientPage,
  CampaignScope,
} from '@/modules/thinkzap/infra/persistence/repositories/prisma-campaign.repository'

/** O que os casos de uso da aba Campanhas leem do outbox (o repositório Prisma). */
export interface CampaignReader {
  listBatches(
    filters: CampaignListFilters,
    scope: CampaignScope,
  ): Promise<CampaignBatchPage>
  findBatch(
    batchId: string,
    scope: CampaignScope,
  ): Promise<CampaignBatchSummary | null>
  listFailureReasons(
    batchId: string,
    scope: CampaignScope,
  ): Promise<CampaignFailureReason[]>
  listRecipients(
    batchId: string,
    filters: CampaignRecipientFilters,
    scope: CampaignScope,
  ): Promise<CampaignRecipientPage>
  listLineIds(scope: CampaignScope): Promise<string[]>
}
