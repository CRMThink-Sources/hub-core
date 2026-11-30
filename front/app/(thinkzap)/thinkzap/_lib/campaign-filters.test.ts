import { describe, expect, it } from 'vitest'
import {
  CAMPAIGN_RECIPIENT_STATUSES,
  DEFAULT_CAMPAIGN_FILTERS,
  DEFAULT_CAMPAIGN_RECIPIENT_FILTERS,
  isCampaignRecipientStatus,
  readCampaignFilters,
  readCampaignRecipientFilters,
  toCampaignApiQuery,
  toCampaignRecipientsApiQuery,
  writeCampaignFilters,
  writeCampaignRecipientFilters,
  type CampaignFilters,
  type CampaignRecipientFilters,
} from './campaign-filters'
import { sendStatusView } from './send-status'

const params = (query: string) => new URLSearchParams(query)

describe('filtros da lista de campanhas', () => {
  it('sem parâmetros usa os últimos 30 dias, sem linha, página 1', () => {
    expect(readCampaignFilters(params(''))).toEqual(DEFAULT_CAMPAIGN_FILTERS)
    expect(DEFAULT_CAMPAIGN_FILTERS.period).toEqual({
      kind: 'preset',
      days: 30,
    })
  })

  it('a URL limpa é a do estado inicial', () => {
    expect(writeCampaignFilters(DEFAULT_CAMPAIGN_FILTERS)).toBe('')
  })

  it.each<CampaignFilters>([
    { period: { kind: 'preset', days: 7 }, lineId: null, page: 1 },
    { period: { kind: 'preset', days: 90 }, lineId: '4821', page: 3 },
    {
      period: { kind: 'custom', from: '2026-11-01', to: '2026-11-15' },
      lineId: null,
      page: 2,
    },
  ])('ida e volta pela query string é exata (%#)', filters => {
    expect(readCampaignFilters(params(writeCampaignFilters(filters)))).toEqual(
      filters,
    )
  })

  it.each([
    ['period=999', 'preset desconhecido'],
    ['period=abc', 'texto no lugar do preset'],
    ['period=custom', 'custom sem datas'],
    ['period=custom&from=2026-02-31&to=2026-03-01', 'dia inexistente'],
    ['period=custom&from=2026-11-20&to=2026-11-01', 'datas invertidas'],
    ['page=0', 'página zero'],
    ['page=-2', 'página negativa'],
    ['page=abc', 'página não numérica'],
    ['page=10001', 'página acima do teto da API'],
    ['page=1e308', 'página em notação científica'],
  ])('valor inválido volta ao padrão (%s: %s)', query => {
    expect(readCampaignFilters(params(query))).toEqual(DEFAULT_CAMPAIGN_FILTERS)
  })

  it('linha vazia, só espaços ou comprida demais é ignorada', () => {
    expect(readCampaignFilters(params('line=%20%20')).lineId).toBeNull()
    expect(
      readCampaignFilters(params(`line=${'x'.repeat(192)}`)).lineId,
    ).toBeNull()
    expect(readCampaignFilters(params('line=4821')).lineId).toBe('4821')
  })
})

describe('toCampaignApiQuery', () => {
  const now = new Date(2026, 10, 30, 15, 30)

  it('preset de 30 dias é hoje e os 29 anteriores, em instantes locais completos', () => {
    const query = toCampaignApiQuery(DEFAULT_CAMPAIGN_FILTERS, now)

    expect(new Date(query.from)).toEqual(new Date(2026, 10, 1, 0, 0, 0, 0))
    expect(new Date(query.to)).toEqual(new Date(2026, 10, 30, 23, 59, 59, 999))
    // Instante completo com offset (Z), nunca `YYYY-MM-DD`: a API leria dia UTC.
    expect(query.from).toMatch(/Z$/)
    expect(query.to).toMatch(/Z$/)
  })

  it('período personalizado vai do início do primeiro dia ao fim do último', () => {
    const query = toCampaignApiQuery(
      {
        ...DEFAULT_CAMPAIGN_FILTERS,
        period: { kind: 'custom', from: '2026-11-10', to: '2026-11-12' },
      },
      now,
    )

    expect(new Date(query.from)).toEqual(new Date(2026, 10, 10, 0, 0, 0, 0))
    expect(new Date(query.to)).toEqual(new Date(2026, 10, 12, 23, 59, 59, 999))
  })

  it('só manda linha e página quando diferem do padrão', () => {
    expect(
      toCampaignApiQuery(DEFAULT_CAMPAIGN_FILTERS, now),
    ).not.toHaveProperty('line')
    expect(
      toCampaignApiQuery(DEFAULT_CAMPAIGN_FILTERS, now),
    ).not.toHaveProperty('page')
    expect(
      toCampaignApiQuery(
        { ...DEFAULT_CAMPAIGN_FILTERS, lineId: '4821', page: 4 },
        now,
      ),
    ).toMatchObject({ line: '4821', page: 4 })
  })
})

describe('filtros dos destinatários', () => {
  it('sem parâmetros: sem status, sem telefone, página 1', () => {
    expect(readCampaignRecipientFilters(params(''))).toEqual(
      DEFAULT_CAMPAIGN_RECIPIENT_FILTERS,
    )
    expect(
      writeCampaignRecipientFilters(DEFAULT_CAMPAIGN_RECIPIENT_FILTERS),
    ).toBe('')
  })

  it.each<CampaignRecipientFilters>([
    { status: 'FAILED', destination: null, page: 1 },
    { status: null, destination: '5511', page: 2 },
    { status: 'READ', destination: '99', page: 5 },
  ])('ida e volta pela query string é exata (%#)', filters => {
    expect(
      readCampaignRecipientFilters(
        params(writeCampaignRecipientFilters(filters)),
      ),
    ).toEqual(filters)
  })

  it('status inválido volta ao padrão, inclusive PARTIAL, que não existe em campanha', () => {
    expect(
      readCampaignRecipientFilters(params('status=PARTIAL')).status,
    ).toBeNull()
    expect(readCampaignRecipientFilters(params('status=xyz')).status).toBeNull()
    expect(
      readCampaignRecipientFilters(params('status=failed')).status,
    ).toBeNull()
  })

  it('manda à API só o que difere do padrão', () => {
    expect(
      toCampaignRecipientsApiQuery(DEFAULT_CAMPAIGN_RECIPIENT_FILTERS),
    ).toEqual({})
    expect(
      toCampaignRecipientsApiQuery({
        status: 'FAILED',
        destination: '5511',
        page: 3,
      }),
    ).toEqual({ status: 'FAILED', destination: '5511', page: 3 })
  })

  it('todo estado de destinatário tem um selo próprio, e PARTIAL fica de fora', () => {
    for (const status of CAMPAIGN_RECIPIENT_STATUSES) {
      expect(isCampaignRecipientStatus(status)).toBe(true)
      // Um estado conhecido nunca cai no rótulo de "desconhecido" por engano.
      if (status !== 'UNKNOWN') {
        expect(sendStatusView(status).labelKey).toBe(
          `status.${status.toLowerCase()}`,
        )
      }
    }
    expect(isCampaignRecipientStatus('PARTIAL')).toBe(false)
  })
})
