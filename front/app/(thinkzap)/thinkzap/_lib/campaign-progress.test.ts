import { describe, expect, it } from 'vitest'
import {
  CAMPAIGN_SEGMENTS,
  SEGMENT_TONE,
  exclusiveCounts,
  progressSegments,
  type CampaignProgress,
} from './campaign-progress'

const progress = (
  overrides: Partial<CampaignProgress> = {},
): CampaignProgress => ({
  total: 0,
  waiting: 0,
  sent: 0,
  delivered: 0,
  read: 0,
  failed: 0,
  unknown: 0,
  ...overrides,
})

const percentOf = (p: CampaignProgress) =>
  Object.fromEntries(progressSegments(p).map(s => [s.segment, s.percent]))

const sumPercent = (p: CampaignProgress) =>
  progressSegments(p).reduce((acc, s) => acc + s.percent, 0)

describe('exclusiveCounts', () => {
  it('tira do funil as faixas exclusivas (cenário 100/90/60/30/10)', () => {
    // 100 destinatários: 90 aceitos, 60 entregues (30 deles lidos), 10 falhos.
    expect(
      exclusiveCounts(
        progress({ total: 100, sent: 90, delivered: 60, read: 30, failed: 10 }),
      ),
    ).toEqual({
      read: 30,
      delivered: 30,
      sent: 30,
      waiting: 0,
      unknown: 0,
      failed: 10,
    })
  })

  it('funil inconsistente nunca produz faixa negativa', () => {
    const counts = exclusiveCounts(
      progress({ sent: 5, delivered: 9, read: 12, failed: -3, waiting: NaN }),
    )

    for (const key of CAMPAIGN_SEGMENTS) {
      expect(counts[key]).toBeGreaterThanOrEqual(0)
    }
    expect(counts.failed).toBe(0)
    expect(counts.waiting).toBe(0)
  })
})

describe('progressSegments', () => {
  it('campanha sem destinatários: tudo zero, sem divisão por zero', () => {
    const segments = progressSegments(progress())

    expect(segments.every(s => s.percent === 0 && s.count === 0)).toBe(true)
    expect(segments.every(s => Number.isFinite(s.percent))).toBe(true)
  })

  it('as faixas somam exatamente 100, mesmo quando o arredondamento puro daria 99', () => {
    // 1/3 cada: arredondar uma a uma daria 33+33+33 = 99.
    const p = progress({ total: 3, sent: 1, waiting: 1, failed: 1 })

    expect(sumPercent(p)).toBe(100)
  })

  it('as faixas somam 100 também quando o arredondamento puro daria 101', () => {
    // 6 faixas com restos iguais: 16,67% cada nas seis.
    const p = progress({
      total: 6,
      read: 1,
      delivered: 2,
      sent: 3,
      waiting: 1,
      unknown: 1,
      failed: 1,
    })

    expect(sumPercent(p)).toBe(100)
  })

  it.each([
    progress({ total: 100, sent: 90, delivered: 60, read: 30, failed: 10 }),
    progress({
      total: 7,
      sent: 4,
      delivered: 2,
      read: 1,
      waiting: 2,
      failed: 1,
    }),
    progress({ total: 1, failed: 1 }),
    progress({
      total: 1000,
      sent: 333,
      delivered: 111,
      read: 11,
      waiting: 333,
      unknown: 1,
      failed: 333,
    }),
  ])('soma 100 em campanhas reais (%#)', p => {
    expect(sumPercent(p)).toBe(100)
  })

  it('o cenário de 100 destinatários vira 30/30/30/10', () => {
    expect(
      percentOf(
        progress({ total: 100, sent: 90, delivered: 60, read: 30, failed: 10 }),
      ),
    ).toEqual({
      read: 30,
      delivered: 30,
      sent: 30,
      waiting: 0,
      unknown: 0,
      failed: 10,
    })
  })

  it('faixa vazia nunca ganha ponto do arredondamento', () => {
    const segments = progressSegments(
      progress({ total: 3, sent: 1, waiting: 2 }),
    )

    for (const s of segments) {
      if (s.count === 0) expect(s.percent).toBe(0)
    }
    expect(segments.reduce((acc, s) => acc + s.percent, 0)).toBe(100)
  })

  it('campanha toda falha mostra 100% de falhos', () => {
    expect(percentOf(progress({ total: 5, failed: 5 })).failed).toBe(100)
  })

  it('devolve as faixas na ordem do funil, uma por segmento', () => {
    expect(
      progressSegments(progress({ total: 1, sent: 1 })).map(s => s.segment),
    ).toEqual([...CAMPAIGN_SEGMENTS])
  })
})

describe('SEGMENT_TONE', () => {
  it('toda faixa tem rótulo e cor próprios', () => {
    for (const segment of CAMPAIGN_SEGMENTS) {
      expect(SEGMENT_TONE[segment].labelKey).toBe(`segment.${segment}`)
      expect(SEGMENT_TONE[segment].barClassName).toMatch(/^bg-/)
    }
    const classes = CAMPAIGN_SEGMENTS.map(s => SEGMENT_TONE[s].barClassName)
    expect(new Set(classes).size).toBe(classes.length)
  })
})
