import { describe, expect, it } from 'vitest'
import { InvalidCampaignFilterError } from '@/modules/thinkzap/domain/errors/invalid-campaign-filter.error'
import {
  CAMPAIGN_RECIPIENT_STATUSES,
  normalizeCampaignListFilters,
  normalizeCampaignRecipientFilters,
} from '@/modules/thinkzap/domain/campaign-list-filters'
import {
  SEND_LIST_MAX_LIMIT,
  SEND_LIST_MAX_PAGE,
} from '@/modules/thinkzap/domain/send-list-filters'

const now = new Date('2026-11-30T12:00:00.000Z')
const daysAgo = (days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000)

describe('normalizeCampaignListFilters', () => {
  it('usa os últimos 30 dias, página 1 e limite 20 quando nada vem', () => {
    expect(normalizeCampaignListFilters({}, now)).toEqual({
      from: daysAgo(30),
      to: now,
      subscriptionItemId: null,
      page: 1,
      limit: 20,
    })
  })

  it('limita um período acima da retenção a ela, sem recusar', () => {
    const filters = normalizeCampaignListFilters(
      { from: daysAgo(200), to: now },
      now,
    )

    expect(filters.from).toEqual(daysAgo(90))
  })

  it('usa a retenção configurada quando menor que 90 dias', () => {
    const filters = normalizeCampaignListFilters({ from: daysAgo(60) }, now, 30)

    expect(filters.from).toEqual(daysAgo(30))
  })

  it('limita o fim ao agora e troca datas invertidas', () => {
    const future = new Date(now.getTime() + 86_400_000)
    expect(normalizeCampaignListFilters({ to: future }, now).to).toEqual(now)

    const swapped = normalizeCampaignListFilters(
      { from: daysAgo(1), to: daysAgo(5) },
      now,
    )
    expect(swapped.from).toEqual(daysAgo(5))
    expect(swapped.to).toEqual(daysAgo(1))
  })

  it('recusa data inválida', () => {
    expect(() => normalizeCampaignListFilters({ from: 'ontem' }, now)).toThrow(
      InvalidCampaignFilterError,
    )
  })

  it('ajusta página e limite fora da faixa e aceita a linha', () => {
    const filters = normalizeCampaignListFilters(
      { page: 1e308, limit: 5000, line: ' 4821 ' },
      now,
    )

    expect(filters.page).toBe(SEND_LIST_MAX_PAGE)
    expect(filters.limit).toBe(SEND_LIST_MAX_LIMIT)
    expect(filters.subscriptionItemId).toBe('4821')
    expect(
      normalizeCampaignListFilters({ page: -3, limit: 0 }, now),
    ).toMatchObject({ page: 1, limit: 1 })
  })
})

describe('normalizeCampaignRecipientFilters', () => {
  it('aceita cada estado de destinatário, sem diferença de caixa', () => {
    for (const status of CAMPAIGN_RECIPIENT_STATUSES) {
      expect(
        normalizeCampaignRecipientFilters({ status: status.toLowerCase() })
          .status,
      ).toBe(status)
    }
  })

  it('recusa status inválido, inclusive PARTIAL, que não existe em campanha', () => {
    expect(() =>
      normalizeCampaignRecipientFilters({ status: 'PARTIAL' }),
    ).toThrow(InvalidCampaignFilterError)
    expect(() => normalizeCampaignRecipientFilters({ status: 'x' })).toThrow(
      /WAITING, SENT, DELIVERED, READ, FAILED ou UNKNOWN/,
    )
  })

  it('reduz o telefone a dígitos e descarta o que não tem nenhum', () => {
    expect(
      normalizeCampaignRecipientFilters({ destination: '+55 (11) 99999-8888' })
        .destination,
    ).toBe('5511999998888')
    expect(
      normalizeCampaignRecipientFilters({ destination: 'abc' }).destination,
    ).toBeNull()
  })
})
