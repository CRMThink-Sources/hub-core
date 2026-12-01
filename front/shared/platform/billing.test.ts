import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'
import {
  billingErrorCode,
  formatPlanAmount,
  isPaidSubscription,
  platformAppCode,
  subscriptionPlans,
  type BillingPlan,
  type BillingSubscription,
} from './billing'

const subscription = (status: BillingSubscription['status']) =>
  ({ status }) as BillingSubscription

describe('isPaidSubscription', () => {
  it.each([
    ['active', true],
    ['past_due', true],
    ['trialing', false],
    ['cancelled', false],
    ['trial_expired', false],
  ] as const)('%s -> %s', (status, expected) => {
    expect(isPaidSubscription(subscription(status))).toBe(expected)
  })

  it('sem assinatura -> false', () => {
    expect(isPaidSubscription(null)).toBe(false)
  })
})

describe('platformAppCode', () => {
  it('usa o code configurado', () => {
    expect(
      platformAppCode('clicksign', {
        importsheet: '',
        clicksign: 'gustavo.clicksign',
      }),
    ).toBe('gustavo.clicksign')
  })

  it('vazio cai no id do hub-core', () => {
    expect(
      platformAppCode('importsheet', { importsheet: '', clicksign: '' }),
    ).toBe('crmthink.importsheet')
  })
})

describe('subscriptionPlans', () => {
  it('mantém só planos recorrentes', () => {
    const plans = [
      { id: 1, type: 'subscription' },
      { id: 2, type: 'one_time' },
    ] as BillingPlan[]

    expect(subscriptionPlans(plans).map(plan => plan.id)).toEqual([1])
  })
})

describe('formatPlanAmount', () => {
  it('converte centavos em BRL', () => {
    expect(formatPlanAmount(9900, 'pt-BR').replace(/\s/g, ' ')).toBe('R$ 99,00')
  })
})

describe('billingErrorCode', () => {
  function axiosError(status: number | null, data?: unknown) {
    const config = { headers: new AxiosHeaders() }
    return new AxiosError(
      'x',
      'ERR',
      config,
      null,
      status === null
        ? undefined
        : { status, statusText: '', headers: {}, config, data },
    )
  }

  it('lê o code do envelope', () => {
    expect(
      billingErrorCode(
        axiosError(409, { error: { code: 'SUBSCRIPTION_ALREADY_EXISTS' } }),
      ),
    ).toBe('SUBSCRIPTION_ALREADY_EXISTS')
  })

  it('sem resposta -> NETWORK_ERROR', () => {
    expect(billingErrorCode(axiosError(null))).toBe('NETWORK_ERROR')
  })

  it('resposta sem envelope -> UNKNOWN', () => {
    expect(billingErrorCode(axiosError(500, 'oops'))).toBe('UNKNOWN')
  })

  it('erro que não é do axios -> UNKNOWN', () => {
    expect(billingErrorCode(new Error('x'))).toBe('UNKNOWN')
  })
})
