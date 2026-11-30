'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CheckIcon,
  CreditCardIcon,
  ExternalLinkIcon,
  InfoIcon,
  LoaderCircleIcon,
  LockIcon,
  ShieldAlertIcon,
} from 'lucide-react'
import { BX24Script, useBX24 } from '@/bitrix'
import { Button } from '@/components/ui/button'
import {
  billingErrorCode,
  fetchBilling,
  formatPlanAmount,
  isPaidSubscription,
  openBillingPortal,
  platformAppCode,
  startCheckout,
  subscriptionPlans,
  type BillingApp,
  type BillingOverview,
  type BillingPlan,
  type BillingSubscriptionStatus,
} from '@/shared/platform/billing'
import { usePlatformSession } from '@/shared/platform/use-platform-session'
import { StripeCheckout } from './stripe-checkout'

const POLL_ATTEMPTS = 10
const POLL_INTERVAL_MS = 3_000

// Sessão recusada por instalação sem vínculo com o platform: só reinstalando
// pelo Market a instalação passa a existir lá.
const NOT_LINKED_CODES = new Set([
  'INSTALLATION_NOT_ACTIVE',
  'INSTALLATION_NOT_FOUND',
  'TOKEN_APP_MISMATCH',
])

const STATUS_STYLE: Record<BillingSubscriptionStatus, string> = {
  active: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  past_due: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  trialing: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  cancelled: 'bg-muted text-muted-foreground ring-border',
  trial_expired: 'bg-muted text-muted-foreground ring-border',
}

type Props = {
  app: BillingApp
  /** Conteúdo do app no card do plano atual, só no plano gratuito (ex.: cota usada). */
  freePlanExtra?: React.ReactNode
}

function Notice({
  tone = 'warning',
  children,
}: {
  tone?: 'warning' | 'info'
  children: React.ReactNode
}) {
  const Icon = tone === 'warning' ? ShieldAlertIcon : InfoIcon
  return (
    <div
      role="status"
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
        tone === 'warning'
          ? 'border-amber-200 bg-amber-50 text-amber-800'
          : 'border-border bg-muted/40 text-foreground'
      }`}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </div>
  )
}

function SkeletonCard({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-xl border border-border bg-card p-6 ${className}`}
    >
      <div className="h-4 w-24 rounded bg-muted" />
      <div className="mt-3 h-6 w-48 rounded bg-muted" />
    </div>
  )
}

/**
 * Tela de assinatura (plano atual, planos, checkout e portal de cobrança) via
 * crmthink-platform. Não decide o que o app libera: só mostra e contrata.
 * Cores pelo tema do app (`primary`), que o layout de cada app define.
 */
export function BillingView({ app, freePlanExtra }: Props) {
  const { t, i18n } = useTranslation('shared/billing')
  const [scriptLoaded, setScriptLoaded] = useState(false)
  const bx24 = useBX24(scriptLoaded)
  const session = usePlatformSession(platformAppCode(app), bx24.ready)
  const token = session.status === 'active' ? session.session.token : null
  // O polling dura até 30s e a sessão pode renovar no meio.
  const tokenRef = useRef(token)
  tokenRef.current = token

  const [overview, setOverview] = useState<BillingOverview | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyPlanId, setBusyPlanId] = useState<number | null>(null)
  const [openingPortal, setOpeningPortal] = useState(false)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [processing, setProcessing] = useState(false)

  const load = useCallback(async () => {
    const current = tokenRef.current
    if (!current) return null
    const data = await fetchBilling(app, current)
    setOverview(data)
    return data
  }, [app])

  const hasToken = token !== null
  useEffect(() => {
    if (!hasToken) return
    load().catch(() => setLoadError(true))
  }, [hasToken, load])

  function errorMessage(error: unknown): string {
    const code = billingErrorCode(error)
    return t(`erros.${code}`, { defaultValue: t('erros.UNKNOWN') })
  }

  async function subscribe(plan: BillingPlan) {
    if (!tokenRef.current) return
    setBusyPlanId(plan.id)
    setActionError(null)
    try {
      setClientSecret(await startCheckout(app, tokenRef.current, plan.id))
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setBusyPlanId(null)
    }
  }

  async function manage() {
    if (!tokenRef.current) return
    setOpeningPortal(true)
    setActionError(null)
    try {
      window.open(
        await openBillingPortal(app, tokenRef.current),
        '_blank',
        'noopener',
      )
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setOpeningPortal(false)
    }
  }

  /**
   * O `onComplete` do Stripe não prova a assinatura: ela só existe quando o
   * platform recebe o webhook do Stripe. Consulta até aparecer.
   */
  async function waitForSubscription() {
    setClientSecret(null)
    setProcessing(true)
    for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
      await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS))
      const data = await load().catch(() => null)
      if (data && isPaidSubscription(data.subscription)) {
        setProcessing(false)
        return
      }
    }
    setProcessing(false)
    setActionError(t('pagamentoEmProcessamento'))
  }

  function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString(i18n.language, {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  }

  function body() {
    if (bx24.error) return <Notice>{t('foraDoBitrix')}</Notice>
    if (session.status === 'error') {
      if (session.code === 'NOT_CONFIGURED') {
        return <Notice tone="info">{t('naoConfigurado')}</Notice>
      }
      if (NOT_LINKED_CODES.has(session.code)) {
        return <Notice tone="info">{t('reinstalar')}</Notice>
      }
      return <Notice>{t('indisponivel')}</Notice>
    }
    if (loadError) return <Notice>{t('indisponivel')}</Notice>
    if (!overview) {
      return (
        <>
          <SkeletonCard />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard className="h-56" />
          </div>
        </>
      )
    }

    const { subscription, isAdmin, publishableKey } = overview
    const paid = isPaidSubscription(subscription)
    const plans = subscriptionPlans(overview.plans)

    if (clientSecret) {
      return (
        <StripeCheckout
          publishableKey={publishableKey}
          clientSecret={clientSecret}
          onClose={() => setClientSecret(null)}
          onComplete={() => void waitForSubscription()}
        />
      )
    }

    return (
      <>
        {/* plano atual */}
        <section className="rounded-xl border border-border bg-card p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <CreditCardIcon className="size-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {t('planoAtual')}
                </p>
                {subscription ? (
                  <>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold tracking-tight text-foreground">
                        {subscription.plan.name ?? t('planoSemNome')}
                      </h2>
                      <span
                        className={`inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLE[subscription.status]}`}
                      >
                        {t(`status.${subscription.status}`)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t(
                        subscription.cancelAtPeriodEnd
                          ? 'terminaEm'
                          : 'renovaEm',
                        { date: formatDate(subscription.periodEnd) },
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <h2 className="mt-1 text-lg font-semibold tracking-tight text-foreground">
                      {t('semAssinatura')}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t('semAssinaturaDescricao')}
                    </p>
                  </>
                )}
                {!paid && freePlanExtra}
              </div>
            </div>

            {paid && isAdmin && (
              <Button
                type="button"
                variant="outline"
                disabled={openingPortal}
                onClick={() => void manage()}
              >
                {openingPortal ? (
                  <LoaderCircleIcon className="animate-spin" />
                ) : (
                  <ExternalLinkIcon />
                )}
                {t('gerenciar')}
              </Button>
            )}
          </div>
        </section>

        {!isAdmin && <Notice tone="info">{t('somenteAdmin')}</Notice>}
        {processing && (
          <Notice tone="info">
            <span className="inline-flex items-center gap-2">
              <LoaderCircleIcon className="size-4 animate-spin" />
              {t('confirmando')}
            </span>
          </Notice>
        )}
        {actionError && <Notice>{actionError}</Notice>}

        {/* planos */}
        {!paid && (
          <section className="flex flex-col gap-4">
            <div>
              <h3 className="text-base font-semibold tracking-tight text-foreground">
                {t('planosDisponiveis')}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('planosDescricao')}
              </p>
            </div>

            {plans.length === 0 ? (
              <Notice tone="info">{t('semPlanos')}</Notice>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {plans.map(plan => (
                  <div
                    key={plan.id}
                    className="flex flex-col rounded-xl border border-border bg-card p-6 shadow-xs transition-shadow hover:shadow-md"
                  >
                    <p className="text-sm font-semibold text-foreground">
                      {plan.name}
                    </p>
                    <p className="mt-3 flex items-baseline gap-1">
                      <span className="text-3xl font-bold tracking-tight text-foreground">
                        {formatPlanAmount(plan.amount, i18n.language)}
                      </span>
                      {plan.interval && (
                        <span className="text-sm text-muted-foreground">
                          /{t(`intervalo.${plan.interval}`)}
                        </span>
                      )}
                    </p>

                    <ul className="mt-5 flex flex-col gap-2 border-t border-border pt-5 text-sm text-muted-foreground">
                      <li className="flex items-center gap-2">
                        <CheckIcon className="size-4 text-primary" />
                        {t('beneficioRenovacao')}
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckIcon className="size-4 text-primary" />
                        {t('beneficioCancelamento')}
                      </li>
                    </ul>

                    <Button
                      type="button"
                      className="mt-6 w-full"
                      disabled={!isAdmin || busyPlanId !== null || processing}
                      onClick={() => void subscribe(plan)}
                    >
                      {busyPlanId === plan.id && (
                        <LoaderCircleIcon className="animate-spin" />
                      )}
                      {t('assinar')}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <LockIcon className="size-3.5" />
          {t('pagamentoSeguro')}
        </p>
      </>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <BX24Script onLoad={() => setScriptLoaded(true)} />
      <div className="rounded-xl border border-border bg-card p-6">
        <h1 className="text-xl font-bold tracking-tight text-foreground">
          {t('titulo')}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('subtitulo')}</p>
      </div>
      {body()}
    </div>
  )
}
