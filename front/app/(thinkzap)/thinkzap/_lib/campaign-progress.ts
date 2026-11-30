/**
 * O andamento de uma campanha, como a API devolve: um funil.
 * `total >= sent >= delivered >= read`, em que Enviados inclui o que já foi entregue e
 * lido, e Entregues inclui os lidos. `waiting`, `failed` e `unknown` ficam fora do funil.
 */
export type CampaignProgress = {
  total: number
  waiting: number
  sent: number
  delivered: number
  read: number
  failed: number
  unknown: number
}

/** As faixas da barra, **exclusivas**: cada destinatário cai em uma só. */
export const CAMPAIGN_SEGMENTS = [
  'read',
  'delivered',
  'sent',
  'waiting',
  'unknown',
  'failed',
] as const

export type CampaignSegment = (typeof CAMPAIGN_SEGMENTS)[number]

export type CampaignSegmentView = {
  segment: CampaignSegment
  /** Quantos destinatários; a barra e os números ao lado leem o mesmo valor. */
  count: number
  /** Percentual inteiro; as faixas somam exatamente 100 (ou 0 sem destinatários). */
  percent: number
}

const nonNegative = (value: number): number =>
  Number.isFinite(value) && value > 0 ? Math.floor(value) : 0

/**
 * Tira do funil as contagens exclusivas: lidos; entregues e não lidos; aceitos e sem
 * confirmação de entrega. Um funil inconsistente (API mais nova, dado em trânsito) nunca
 * produz faixa negativa: o `max(0, ...)` fixa o piso em zero.
 */
export function exclusiveCounts(
  progress: CampaignProgress,
): Record<CampaignSegment, number> {
  const read = nonNegative(progress.read)
  const delivered = nonNegative(progress.delivered)
  const sent = nonNegative(progress.sent)
  return {
    read,
    delivered: Math.max(0, delivered - read),
    sent: Math.max(0, sent - delivered),
    waiting: nonNegative(progress.waiting),
    unknown: nonNegative(progress.unknown),
    failed: nonNegative(progress.failed),
  }
}

/**
 * As faixas da barra de andamento com percentuais inteiros que **somam 100**.
 *
 * Arredondar cada faixa isoladamente dá 99 ou 101; o método do maior resto distribui os
 * pontos que sobram. Sem destinatários (`total` zero) todas as faixas valem 0, sem
 * divisão por zero. A base é a soma das faixas, e não `total`, para a barra fechar
 * mesmo que a API devolva um `total` desencontrado.
 */
export function progressSegments(
  progress: CampaignProgress,
): CampaignSegmentView[] {
  const counts = exclusiveCounts(progress)
  const sum = CAMPAIGN_SEGMENTS.reduce((acc, key) => acc + counts[key], 0)

  if (sum === 0) {
    return CAMPAIGN_SEGMENTS.map(segment => ({
      segment,
      count: 0,
      percent: 0,
    }))
  }

  const shares = CAMPAIGN_SEGMENTS.map(segment => {
    const exact = (counts[segment] / sum) * 100
    return { segment, count: counts[segment], floor: Math.floor(exact), exact }
  })
  let remaining = 100 - shares.reduce((acc, share) => acc + share.floor, 0)

  // Os maiores restos primeiro; o empate cai na ordem do funil (estável).
  const byRemainder = shares
    .map((share, index) => ({ index, rest: share.exact - share.floor }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index)
  const bonus = new Map<number, number>()
  for (const { index, rest } of byRemainder) {
    if (remaining <= 0) break
    // Faixa vazia nunca ganha ponto.
    if (shares[index].count === 0 || rest === 0) continue
    bonus.set(index, 1)
    remaining -= 1
  }

  return shares.map((share, index) => ({
    segment: share.segment,
    count: share.count,
    percent: share.floor + (bonus.get(index) ?? 0),
  }))
}

export type CampaignSegmentTone = {
  /** Chave de tradução relativa ao namespace da aba (`campanhas.json`). */
  labelKey: `segment.${CampaignSegment}`
  /** Classe Tailwind do preenchimento, literal para o JIT enxergar. */
  barClassName: string
}

/**
 * Cor por faixa, igual à dos selos de status da aba Envios (`send-status.ts`): a cor
 * nunca é o único sinal, porque o rótulo e o número acompanham cada faixa.
 */
export const SEGMENT_TONE: Record<CampaignSegment, CampaignSegmentTone> = {
  read: { labelKey: 'segment.read', barClassName: 'bg-emerald-600' },
  delivered: { labelKey: 'segment.delivered', barClassName: 'bg-green-400' },
  sent: { labelKey: 'segment.sent', barClassName: 'bg-blue-400' },
  waiting: { labelKey: 'segment.waiting', barClassName: 'bg-gray-300' },
  unknown: { labelKey: 'segment.unknown', barClassName: 'bg-amber-400' },
  failed: { labelKey: 'segment.failed', barClassName: 'bg-red-500' },
}
