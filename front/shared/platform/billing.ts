import axios from 'axios'
import { APP_CODES } from '@/shared/app/app-codes'
import { envConfig } from '@/shared/infra/env-config'

export type BillingSubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'cancelled'
  | 'trial_expired'

export type BillingPlanInterval =
  | 'monthly'
  | 'quarterly'
  | 'semiannual'
  | 'yearly'

export type BillingPlan = {
  id: number
  name: string
  amount: number
  interval: BillingPlanInterval | null
  type: 'subscription' | 'one_time'
}

export type BillingSubscription = {
  subscriptionId: number
  status: BillingSubscriptionStatus
  plan: { id: number; name?: string }
  periodEnd: string
  cancelAtPeriodEnd: boolean
}

export type BillingOverview = {
  subscription: BillingSubscription | null
  plans: BillingPlan[]
  publishableKey: string
  isAdmin: boolean
}

/** Mesma lista da API (`PAID_STATUSES`): trial não conta como assinante. */
export const PAID_STATUSES: readonly BillingSubscriptionStatus[] = [
  'active',
  'past_due',
]

export function isPaidSubscription(
  subscription: BillingSubscription | null,
): boolean {
  return subscription !== null && PAID_STATUSES.includes(subscription.status)
}

/** A tela só oferece planos recorrentes. */
export function subscriptionPlans(plans: BillingPlan[]): BillingPlan[] {
  return plans.filter(plan => plan.type === 'subscription')
}

/** `amount` vem em centavos de BRL. */
export function formatPlanAmount(amount: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'BRL',
  }).format(amount / 100)
}

export type BillingApp = 'importsheet' | 'clicksign'

/** Code do app no platform, usado para abrir a sessão. */
export function platformAppCode(
  app: BillingApp,
  configured: Record<BillingApp, string> = envConfig.platformAppCodes,
): string {
  return configured[app] || APP_CODES[app]
}

function billingClient(app: BillingApp, token: string) {
  return axios.create({
    baseURL: `${envConfig.apiUrl}/${app}/billing`,
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function fetchBilling(
  app: BillingApp,
  token: string,
): Promise<BillingOverview> {
  const { data } = await billingClient(app, token).get<BillingOverview>('/')
  return data
}

export async function startCheckout(
  app: BillingApp,
  token: string,
  planId: number,
): Promise<string> {
  const { data } = await billingClient(app, token).post<{
    clientSecret: string
  }>('/checkout', { planId })
  return data.clientSecret
}

export async function openBillingPortal(
  app: BillingApp,
  token: string,
): Promise<string> {
  const { data } = await billingClient(app, token).post<{ url: string }>(
    '/portal',
  )
  return data.url
}

/** `code` do envelope `{error: {code}}` da API; `UNKNOWN` se não houver. */
export function billingErrorCode(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const code = (error.response?.data as { error?: { code?: unknown } })?.error
      ?.code
    if (typeof code === 'string') return code
    if (!error.response) return 'NETWORK_ERROR'
  }
  return 'UNKNOWN'
}
