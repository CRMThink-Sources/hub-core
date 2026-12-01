// Formatos do contrato público do crmthink-platform (docs/api/openapi.json no
// repositório do platform). Só os campos que o hub-core usa.

export type PlatformInstallationStatus =
  | 'INSTALLING'
  | 'INSTALL_PENDING'
  | 'ACTIVE'
  | 'UNINSTALLED'
  | 'AUTH_ERROR'

export type PlatformInstallation = {
  installationId: number
  appCode: string
  memberId: string
  domain: string
  status: PlatformInstallationStatus
  applicationToken: string | null
}

export type PlatformToken = {
  accessToken: string
  expiresAt: string
  domain: string
  clientEndpoint: string | null
}

export type PlatformSubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'cancelled'
  | 'trial_expired'

export type PlatformPlanInterval =
  | 'monthly'
  | 'quarterly'
  | 'semiannual'
  | 'yearly'

export type PlatformPlanType = 'subscription' | 'one_time'

export type PlatformSubscription = {
  subscriptionId: number
  status: PlatformSubscriptionStatus
  modality: 'stripe' | 'manual'
  // Plano fora do catálogo atual chega só com o id.
  plan:
    | {
        id: number
        name: string
        interval: PlatformPlanInterval | null
        type: PlatformPlanType
        amount: number
      }
    | { id: number }
  periodStart: string
  periodEnd: string
  cancelAtPeriodEnd: boolean
  trial: { used: boolean; endsAt: string | null }
  version: number
}

export type PlatformPlan = {
  id: number
  productId: number
  productName: string
  name: string
  amount: number
  interval: PlatformPlanInterval | null
  type: PlatformPlanType
  trial: boolean
}

export type PlatformCheckoutSession = {
  clientSecret: string
  sessionId: string
}

export type PlatformBillingPortalSession = { url: string }

export type PlatformInstallerPayload = {
  installationId: number
  memberId: string
  domain: string
  appCode: string
  isReinstall: boolean
}

export type PlatformEventSubscription = {
  id: number
  status: PlatformSubscriptionStatus
  modality: 'stripe' | 'manual'
  planId: number
  periodStart: string
  periodEnd: string
  version: number
}

export type PlatformEvent = {
  eventId: string
  type: string
  appCode: string
  installationId: number
  memberId: string
  occurredAt: string
  subscription: PlatformEventSubscription | null
  data: Record<string, unknown>
}

export type PlatformSessionClaims = {
  sub: string
  aud: string
  iss: string
  exp: number
  installationId: number
  memberId: string
  domain: string
  isAdmin: boolean
  name: string
  departmentIds: number[]
}
