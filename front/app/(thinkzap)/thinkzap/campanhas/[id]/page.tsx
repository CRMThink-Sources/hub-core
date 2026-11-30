'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { InfoIcon, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatPortalDate } from '@/lib/format-date'
import {
  resolveThinkzapClient,
  type ThinkzapHttpClient,
} from '../../_lib/thinkzap-client'
import {
  readCampaignRecipientFilters,
  toCampaignRecipientsApiQuery,
  writeCampaignRecipientFilters,
  type CampaignRecipientFilters,
} from '../../_lib/campaign-filters'
import {
  getCampaign,
  listCampaignRecipients,
  type CampaignDetail,
  type CampaignRecipientsResponse,
} from '../../_lib/thinkzap-campaigns-client'
import { isUnauthorizedError } from '../../_components/envios/envios-view'
import { mergeRecipientFiltersIntoSearch } from '../../_components/campanhas/campanhas-view'
import {
  BackToCampaigns,
  CampanhaNotFound,
  CampanhasError,
  CampanhasLoading,
  CampanhasSessionExpired,
} from '../../_components/campanhas/campanhas-states'
import { CampaignProgressBar } from '../../_components/campanhas/campaign-progress-bar'
import { CampaignFailureReasons } from '../../_components/campanhas/campaign-failure-reasons'
import { CampaignRecipientFilterBar } from '../../_components/campanhas/campaign-recipient-filter-bar'
import { CampaignRecipientsTable } from '../../_components/campanhas/campaign-recipients-table'
import { CampaignsPagination } from '../../_components/campanhas/campaigns-pagination'

const DEFAULT_RETENTION_DAYS = 90

type ClientState =
  | { status: 'loading' }
  | { status: 'ready'; client: ThinkzapHttpClient }
  | { status: 'unauthenticated' }

type DetailState =
  | { status: 'loading' }
  | { status: 'ready'; detail: CampaignDetail }
  | { status: 'not-found' }
  | { status: 'error' }

type RecipientsState =
  | { status: 'loading'; data: CampaignRecipientsResponse | null }
  | { status: 'ready'; data: CampaignRecipientsResponse }
  | { status: 'error' }

/** O id vem da URL (já escapado): um `%` solto não pode derrubar a tela. */
function decodeId(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '')
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/**
 * Detalhe de uma campanha: andamento, motivos das falhas e destinatários. Toda negação
 * da API (outra instalação, inexistente, vencida) cai na mesma tela de "não encontrada".
 */
export default function ThinkzapCampanhaDetailPage() {
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <Suspense fallback={<CampanhasLoading />}>
        <CampanhaDetailContent />
      </Suspense>
    </div>
  )
}

function CampanhaDetailContent() {
  const { t, i18n } = useTranslation('thinkzap/campanhas')
  const locale = i18n.language
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const params = useParams<{ id: string }>()
  const id = decodeId(params?.id)

  const [clientState, setClientState] = useState<ClientState>({
    status: 'loading',
  })
  useEffect(() => {
    const resolved = resolveThinkzapClient()
    setClientState(
      resolved.ok
        ? { status: 'ready', client: resolved.client }
        : { status: 'unauthenticated' },
    )
  }, [])
  const client = clientState.status === 'ready' ? clientState.client : null

  const [detail, setDetail] = useState<DetailState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!client || !id) return
    let cancelled = false
    setDetail(current =>
      current.status === 'ready' ? current : { status: 'loading' },
    )
    getCampaign(client, id)
      .then(result => {
        if (cancelled) return
        setDetail(
          result.kind === 'found'
            ? { status: 'ready', detail: result.detail }
            : { status: 'not-found' },
        )
      })
      .catch((error: unknown) => {
        if (cancelled) return
        if (isUnauthorizedError(error)) {
          setClientState({ status: 'unauthenticated' })
          return
        }
        setDetail({ status: 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [client, id, attempt])

  const filters = useMemo(
    () => readCampaignRecipientFilters(searchParams),
    [searchParams],
  )
  const filtersKey = writeCampaignRecipientFilters(filters)

  const [recipients, setRecipients] = useState<RecipientsState>({
    status: 'loading',
    data: null,
  })

  useEffect(() => {
    if (!client || !id) return
    let cancelled = false
    setRecipients(current => ({
      status: 'loading',
      data: current.status === 'error' ? null : current.data,
    }))
    listCampaignRecipients(client, id, toCampaignRecipientsApiQuery(filters))
      .then(result => {
        if (cancelled) return
        if (result.kind === 'not-found') {
          setDetail({ status: 'not-found' })
          return
        }
        setRecipients({ status: 'ready', data: result.page })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        if (isUnauthorizedError(error)) {
          setClientState({ status: 'unauthenticated' })
          return
        }
        setRecipients({ status: 'error' })
      })
    return () => {
      cancelled = true
    }
    // `filters` entra pela chave: outros parâmetros da URL não refazem a consulta.
  }, [client, id, filtersKey, attempt])

  const changeFilters = useCallback(
    (
      update: (current: CampaignRecipientFilters) => CampaignRecipientFilters,
    ) => {
      // Parte da URL de agora, não do último render.
      const current = readCampaignRecipientFilters(
        new URLSearchParams(window.location.search),
      )
      const search = mergeRecipientFiltersIntoSearch(
        window.location.search,
        update(current),
      )
      router.push(search ? `${pathname}?${search}` : pathname, {
        scroll: false,
      })
    },
    [router, pathname],
  )

  if (clientState.status === 'loading') return <CampanhasLoading />
  if (clientState.status === 'unauthenticated' || !client) {
    return <CampanhasSessionExpired />
  }
  if (detail.status === 'not-found' || !id) {
    return (
      <>
        <BackToCampaigns />
        <CampanhaNotFound />
      </>
    )
  }
  if (detail.status === 'error') {
    return (
      <>
        <BackToCampaigns />
        <CampanhasError onRetry={() => setAttempt(n => n + 1)} />
      </>
    )
  }
  if (detail.status === 'loading') return <CampanhasLoading />

  const campaign = detail.detail
  const number = new Intl.NumberFormat(locale)
  const startedAt = formatPortalDate(campaign.startedAt, locale)
  const lastAt = formatPortalDate(campaign.lastAt, locale)
  const isLoading = recipients.status === 'loading'
  const page = recipients.status === 'error' ? null : recipients.data
  const retentionDays = campaign.retentionDays || DEFAULT_RETENTION_DAYS
  const { progress } = campaign

  // Os cartões trazem o funil (Enviados inclui entregues e lidos); aguardando e sem
  // confirmação só aparecem quando existem, para não poluir a campanha concluída.
  const cards: { key: string; label: string; value: number }[] = [
    { key: 'total', label: t('counts.total'), value: progress.total },
    { key: 'sent', label: t('counts.sent'), value: progress.sent },
    {
      key: 'delivered',
      label: t('counts.delivered'),
      value: progress.delivered,
    },
    { key: 'read', label: t('counts.read'), value: progress.read },
    { key: 'failed', label: t('counts.failed'), value: progress.failed },
    ...(progress.waiting > 0
      ? [
          {
            key: 'waiting',
            label: t('counts.waiting'),
            value: progress.waiting,
          },
        ]
      : []),
    ...(progress.unknown > 0
      ? [
          {
            key: 'unknown',
            label: t('counts.unknown'),
            value: progress.unknown,
          },
        ]
      : []),
  ]

  return (
    <>
      <BackToCampaigns />

      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t('detail.title', { startedAt })}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('detail.period', { startedAt, lastAt })}
          </p>
          <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                {t('detail.line')}
              </dt>
              <dd className="text-foreground">{campaign.line.name}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                {t('detail.template')}
              </dt>
              <dd className="text-foreground">
                {campaign.template
                  ? `${campaign.template.name} (${campaign.template.language})`
                  : t('detail.textTemplate')}
              </dd>
            </div>
          </dl>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => setAttempt(n => n + 1)}
          disabled={isLoading}
        >
          <RefreshCw
            className={isLoading ? 'size-4 animate-spin' : 'size-4'}
            aria-hidden
          />
          {t('refresh')}
        </Button>
      </header>

      <aside className="flex flex-col gap-1 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
        <p className="flex items-start gap-1.5">
          <InfoIcon className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>{t('notices.retention', { retentionDays })}</span>
        </p>
        <p className="pl-5">{t('notices.zapi')}</p>
      </aside>

      <section aria-labelledby="progress-title" className="flex flex-col gap-4">
        <h2
          id="progress-title"
          className="text-lg font-semibold tracking-tight text-foreground"
        >
          {t('detail.progressTitle')}
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {cards.map(card => (
            <div
              key={card.key}
              className="rounded-lg border border-border bg-background px-4 py-3"
            >
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                {card.label}
              </dt>
              <dd className="mt-1 text-2xl font-semibold text-foreground tabular-nums">
                {number.format(card.value)}
              </dd>
            </div>
          ))}
        </dl>
        <CampaignProgressBar progress={progress} locale={locale} showLegend />
      </section>

      <section aria-labelledby="reasons-title" className="flex flex-col gap-3">
        <h2
          id="reasons-title"
          className="text-lg font-semibold tracking-tight text-foreground"
        >
          {t('detail.reasonsTitle')}
        </h2>
        <CampaignFailureReasons
          reasons={campaign.failureReasons}
          locale={locale}
        />
      </section>

      <section
        aria-labelledby="recipients-title"
        aria-busy={isLoading}
        className="flex flex-col gap-4"
      >
        <h2
          id="recipients-title"
          className="text-lg font-semibold tracking-tight text-foreground"
        >
          {t('detail.recipientsTitle')}
        </h2>
        <CampaignRecipientFilterBar
          filters={filters}
          onChange={changeFilters}
        />

        {recipients.status === 'error' ? (
          <CampanhasError onRetry={() => setAttempt(n => n + 1)} />
        ) : !page ? (
          <CampanhasLoading />
        ) : page.items.length === 0 ? (
          <>
            <div className="rounded-lg border border-dashed border-border bg-background p-8 text-center">
              <h3 className="text-base font-medium text-foreground">
                {t('recipients.emptyTitle')}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('recipients.emptyDescription')}
              </p>
            </div>
            {filters.page > 1 && page.total > 0 && (
              <CampaignsPagination
                page={filters.page}
                total={page.total}
                limit={page.limit}
                locale={locale}
                disabled={isLoading}
                onPageChange={next =>
                  changeFilters(current => ({ ...current, page: next }))
                }
              />
            )}
          </>
        ) : (
          <>
            <div
              className={
                isLoading
                  ? 'opacity-60 transition-opacity'
                  : 'transition-opacity'
              }
            >
              <CampaignRecipientsTable items={page.items} locale={locale} />
            </div>
            <CampaignsPagination
              page={filters.page}
              total={page.total}
              limit={page.limit}
              locale={locale}
              disabled={isLoading}
              onPageChange={next =>
                changeFilters(current => ({ ...current, page: next }))
              }
            />
          </>
        )}
      </section>
    </>
  )
}
