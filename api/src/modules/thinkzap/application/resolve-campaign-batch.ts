import { randomUUID } from 'node:crypto'
import { apiLogger } from '@/shared/infra/logger'

/**
 * Descobre a que lote de campanha pertence o destinatário que acaba de chegar.
 *
 * O Bitrix não informa a campanha no disparo (verificado em staging: o payload só traz
 * `code`, `message_id`, `message_to`, `message_body` e campos sem id de campanha), então
 * o ThinkZap agrupa: o mesmo provedor (`code`: linha e template) da mesma instalação,
 * sem novo disparo por `windowMinutes`, é o mesmo lote. A janela é de **inatividade**:
 * cada destinatário renova o prazo, porque a campanha chega em rajada e dura o que durar.
 *
 * **Nunca lança.** Perder o agrupamento é aceitável (o destinatário fica fora da aba ou
 * numa campanha à parte); recusar o disparo por isso não é — o Bitrix marcaria a
 * mensagem como falha e o contato deixaria de receber.
 */

/**
 * Reivindica ou renova o lote de uma chave **de forma atômica**: devolve o id que já
 * existe (renovando o prazo) ou grava e devolve o candidato. Atômico porque uma rajada
 * traz centenas de webhooks simultâneos, e um "ler, senão gravar" abriria vários lotes.
 */
export type CampaignBatchStore = {
  claim: (
    key: string,
    candidateId: string,
    ttlSeconds: number,
  ) => Promise<string>
}

/** O lote mais recente do provedor, lido do banco: plano B quando o Redis falha. */
export type LatestCampaignBatchReader = (
  domainId: string,
  senderCode: string,
) => Promise<{ campaignBatchId: string; createdAt: Date } | null>

export type ResolveCampaignBatchDeps = {
  store: CampaignBatchStore
  latest: LatestCampaignBatchReader
  windowMinutes: number
  newId?: () => string
  now?: () => Date
}

export type ResolveCampaignBatchInput = {
  domainId: string
  /** `CODE` do sender: identifica a linha e, no oficial, o template. */
  senderCode: string
}

/**
 * Sem prefixo de ambiente (o cache do Redis não tem): a instalação entra na chave, e
 * cada ambiente usa um índice de banco de Redis distinto, como o resto do projeto.
 */
export function campaignBatchKey(domainId: string, senderCode: string): string {
  return `thinkzap:campaign-batch:${domainId}:${senderCode}`
}

export async function resolveCampaignBatch(
  input: ResolveCampaignBatchInput,
  deps: ResolveCampaignBatchDeps,
): Promise<string> {
  const newId = deps.newId ?? randomUUID
  const now = deps.now ?? (() => new Date())
  const candidate = newId()

  try {
    return await deps.store.claim(
      campaignBatchKey(input.domainId, input.senderCode),
      candidate,
      deps.windowMinutes * 60,
    )
  } catch (err) {
    // Só contagem e ids: sem telefone nem texto.
    apiLogger.warn(
      { app: 'thinkzap', domainId: input.domainId, err },
      'campaign batch: Redis indisponível, usando o banco para o lote',
    )
  }

  try {
    const latest = await deps.latest(input.domainId, input.senderCode)
    const windowMs = deps.windowMinutes * 60_000
    if (latest && now().getTime() - latest.createdAt.getTime() <= windowMs) {
      return latest.campaignBatchId
    }
  } catch (err) {
    apiLogger.warn(
      { app: 'thinkzap', domainId: input.domainId, err },
      'campaign batch: banco indisponível, abrindo lote novo sem agrupar',
    )
  }

  return candidate
}
