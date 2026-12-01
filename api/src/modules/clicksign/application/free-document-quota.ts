import type { ClickSignDocumentRepository } from '../domain/repositories/clicksign-document.repository'

/** Serializa a contagem e a reserva de uma instalação. */
export type QuotaLock = <T>(appId: string, fn: () => Promise<T>) => Promise<T>

export type DocumentUsage = {
  used: number
  limit: number
  /** Início do próximo mês, quando a contagem zera. */
  resetsAt: Date
}

/** `id` nulo: não deu para registrar, e o envio segue sem entrar na conta. */
export type Reservation =
  | { ok: true; id: string | null }
  | { ok: false; usage: DocumentUsage }

// Brasília não tem horário de verão desde 2019: o mês vira às 03:00 UTC.
const BRASILIA_OFFSET_HOURS = 3

export function monthWindow(now: Date): { start: Date; end: Date } {
  const local = new Date(now.getTime() - BRASILIA_OFFSET_HOURS * 3_600_000)
  const year = local.getUTCFullYear()
  const month = local.getUTCMonth()
  return {
    start: new Date(Date.UTC(year, month, 1, BRASILIA_OFFSET_HOURS)),
    end: new Date(Date.UTC(year, month + 1, 1, BRASILIA_OFFSET_HOURS)),
  }
}

/**
 * Cota mensal de documentos enviados do plano gratuito. Conta no envio (não na
 * assinatura): depois de enviado não dá para segurar o documento, e envio que
 * falha não consome cota. Assinante também é registrado, sem limite.
 */
export class FreeDocumentQuota {
  constructor(
    private readonly documents: ClickSignDocumentRepository,
    private readonly lock: QuotaLock,
    private readonly limit: number,
    private readonly onError: (error: unknown) => void,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async usage(appId: string): Promise<DocumentUsage> {
    const { start, end } = monthWindow(this.now())
    const used = await this.documents.countSince(appId, start)
    return { used, limit: this.limit, resetsAt: end }
  }

  async reserve(input: {
    appId: string
    entity: string
    entityId: string
    limited: boolean
  }): Promise<Reservation> {
    const { limited, ...document } = input
    // Fora do lock: se soltar o lock falhar depois da gravação, o id não se perde.
    let id: string | null = null
    try {
      if (!limited) {
        id = await this.documents.reserve(document)
        return { ok: true, id }
      }
      return await this.lock(input.appId, async () => {
        const usage = await this.usage(input.appId)
        if (usage.used >= usage.limit) return { ok: false, usage }
        id = await this.documents.reserve(document)
        return { ok: true, id }
      })
    } catch (error) {
      // Como no Premium: falha nossa (banco, Redis) não bloqueia o cliente.
      this.onError(error)
      return { ok: true, id }
    }
  }

  async confirm(
    id: string | null,
    keys: { envelopeKey: string; documentKey: string },
  ): Promise<void> {
    if (id) await this.documents.confirm(id, keys)
  }

  async release(id: string | null): Promise<void> {
    if (id) await this.documents.release(id)
  }
}
