import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CAMPAIGN_FILTERS,
  DEFAULT_CAMPAIGN_RECIPIENT_FILTERS,
  readCampaignFilters,
  readCampaignRecipientFilters,
} from '../../_lib/campaign-filters'
import {
  campaignHref,
  clearedCampaignFilters,
  clearedRecipientFilters,
  hasActiveCampaignFilters,
  hasActiveRecipientFilters,
  mergeCampaignFiltersIntoSearch,
  mergeRecipientFiltersIntoSearch,
  withCampaignFilterChange,
  withRecipientFilterChange,
} from './campanhas-view'

describe('mergeCampaignFiltersIntoSearch', () => {
  it('troca só os parâmetros dos filtros e preserva os do iframe do Bitrix', () => {
    const search = mergeCampaignFiltersIntoSearch(
      'DOMAIN=cliente.bitrix24.com.br&member_id=abc&period=90&line=1&page=3',
      { ...DEFAULT_CAMPAIGN_FILTERS, lineId: '4821' },
    )
    const params = new URLSearchParams(search)

    expect(params.get('DOMAIN')).toBe('cliente.bitrix24.com.br')
    expect(params.get('member_id')).toBe('abc')
    expect(params.get('line')).toBe('4821')
    // O que voltou ao padrão sai da URL: período de 30 dias e página 1 não se escrevem.
    expect(params.has('period')).toBe(false)
    expect(params.has('page')).toBe(false)
  })

  it('ida e volta: o que se escreve é o que a leitura devolve', () => {
    const filters = {
      period: { kind: 'preset', days: 7 } as const,
      lineId: '4821',
      page: 2,
    }

    const search = mergeCampaignFiltersIntoSearch('', filters)

    expect(readCampaignFilters(new URLSearchParams(search))).toEqual(filters)
  })

  it('filtros no padrão deixam a URL sem parâmetros de filtro', () => {
    expect(mergeCampaignFiltersIntoSearch('', DEFAULT_CAMPAIGN_FILTERS)).toBe(
      '',
    )
  })
})

describe('mergeRecipientFiltersIntoSearch', () => {
  it('troca só os parâmetros dos destinatários e preserva os demais', () => {
    const search = mergeRecipientFiltersIntoSearch(
      'DOMAIN=cliente.bitrix24.com.br&status=READ&page=2',
      { status: 'FAILED', destination: '5511', page: 1 },
    )
    const params = new URLSearchParams(search)

    expect(params.get('DOMAIN')).toBe('cliente.bitrix24.com.br')
    expect(params.get('status')).toBe('FAILED')
    expect(params.get('destination')).toBe('5511')
    expect(params.has('page')).toBe(false)
  })

  it('ida e volta pela query string é exata', () => {
    const filters = { status: 'READ', destination: '99', page: 4 } as const

    const search = mergeRecipientFiltersIntoSearch('', filters)

    expect(readCampaignRecipientFilters(new URLSearchParams(search))).toEqual(
      filters,
    )
  })
})

describe('mudança de filtro', () => {
  it('qualquer filtro novo volta para a página 1', () => {
    expect(
      withCampaignFilterChange(
        { ...DEFAULT_CAMPAIGN_FILTERS, page: 4 },
        { lineId: '4821' },
      ),
    ).toMatchObject({ lineId: '4821', page: 1 })
    expect(
      withRecipientFilterChange(
        { ...DEFAULT_CAMPAIGN_RECIPIENT_FILTERS, page: 6 },
        { status: 'FAILED' },
      ),
    ).toMatchObject({ status: 'FAILED', page: 1 })
  })

  it('limpar devolve o padrão, sem dividir referência com ele', () => {
    expect(clearedCampaignFilters()).toEqual(DEFAULT_CAMPAIGN_FILTERS)
    expect(clearedCampaignFilters()).not.toBe(DEFAULT_CAMPAIGN_FILTERS)
    expect(clearedRecipientFilters()).toEqual(
      DEFAULT_CAMPAIGN_RECIPIENT_FILTERS,
    )
    expect(clearedRecipientFilters()).not.toBe(
      DEFAULT_CAMPAIGN_RECIPIENT_FILTERS,
    )
  })

  it('a página não conta como filtro ativo', () => {
    expect(
      hasActiveCampaignFilters({ ...DEFAULT_CAMPAIGN_FILTERS, page: 5 }),
    ).toBe(false)
    expect(
      hasActiveCampaignFilters({ ...DEFAULT_CAMPAIGN_FILTERS, lineId: '1' }),
    ).toBe(true)
    expect(
      hasActiveRecipientFilters({
        ...DEFAULT_CAMPAIGN_RECIPIENT_FILTERS,
        page: 5,
      }),
    ).toBe(false)
    expect(
      hasActiveRecipientFilters({
        ...DEFAULT_CAMPAIGN_RECIPIENT_FILTERS,
        status: 'READ',
      }),
    ).toBe(true)
  })
})

describe('campaignHref', () => {
  it('aponta para o detalhe e escapa o id na URL', () => {
    expect(campaignHref('batch-1')).toBe('/thinkzap/campanhas/batch-1')
    expect(campaignHref('a/b?x=1')).toBe('/thinkzap/campanhas/a%2Fb%3Fx%3D1')
  })
})
