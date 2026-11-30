'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { InfoIcon, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  resolveThinkzapClient,
  type ThinkzapHttpClient,
} from '../_lib/thinkzap-client'
import {
  readCampaignFilters,
  toCampaignApiQuery,
  writeCampaignFilters,
  type CampaignFilters,
} from '../_lib/campaign-filters'
import {
  listCampaigns,
  type CampaignListResponse,
} from '../_lib/thinkzap-campaigns-client'
import { isUnauthorizedError } from '../_components/envios/envios-view'
import { mergeCampaignFiltersIntoSearch } from '../_components/campanhas/campanhas-view'
import {
  CampanhasEmpty,
  CampanhasError,
  CampanhasLoading,
  CampanhasSessionExpired,
} from '../_components/campanhas/campanhas-states'
import { CampaignFilterBar } from '../_components/campanhas/campaign-filter-bar'
import { CampaignsTable } from '../_components/campanhas/campaigns-table'
import { CampaignsPagination } from '../_components/campanhas/campaigns-pagination'

/** Prazo do histórico e janela de agrupamento até a primeira resposta da API. */
const DEFAULT_RETENTION_DAYS = 90
const DEFAULT_BATCH_WINDOW_MINUTES = 30

type ClientState =
  | { status: 'loading' }
  | { status: 'ready'; client: ThinkzapHttpClient }
  | { status: 'unauthenticated' }

type ListState =
  | { status: 'loading'; data: CampaignListResponse | null }
  | { status: 'ready'; data: CampaignListResponse }
  | { status: 'error' }

/**
 * Aba Campanhas: uma linha por campanha de marketing do Bitrix, com o andamento. Só o
 * administrador chega aqui (o layout bloqueia a rota e a API recusa os demais). Os
 * filtros e a página vivem na query string (link compartilhável e o "voltar" do
 * navegador desfaz o último filtro); `useSearchParams` exige o `Suspense` abaixo.
 */
export default function ThinkzapCampanhasPage() {
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <Suspense fallback={<CampanhasLoading />}>
        <CampanhasContent />
      </Suspense>
    </div>
  )
}

function CampanhasContent() {
  const { t, i18n } = useTranslation('thinkzap/campanhas')
  const locale = i18n.language
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  // O token vive em sessionStorage (só no cliente): resolver no render daria diferença
  // de hidratação, como na aba Envios.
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

  const filters = useMemo(
    () => readCampaignFilters(searchParams),
    [searchParams],
  )
  // Chave estável dos filtros: o objeto muda a cada leitura da URL.
  const filtersKey = writeCampaignFilters(filters)

  const [list, setList] = useState<ListState>({
    status: 'loading',
    data: null,
  })
  const [attempt, setAttempt] = useState(0)

  const client = clientState.status === 'ready' ? clientState.client : null

  useEffect(() => {
    if (!client) return
    let cancelled = false
    setList(current => ({
      status: 'loading',
      data: current.status === 'error' ? null : current.data,
    }))
    // Datas sempre por `toCampaignApiQuery`: início e fim do dia LOCAL como instante.
    listCampaigns(client, toCampaignApiQuery(filters, new Date()))
      .then(data => {
        if (!cancelled) setList({ status: 'ready', data })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        if (isUnauthorizedError(error)) {
          setClientState({ status: 'unauthenticated' })
          return
        }
        setList({ status: 'error' })
      })
    return () => {
      cancelled = true
    }
    // `filters` entra pela chave: outros parâmetros da URL não refazem a consulta.
  }, [client, filtersKey, attempt])

  const changeFilters = useCallback(
    (update: (current: CampaignFilters) => CampaignFilters) => {
      // Parte da URL de agora, não do último render: duas mudanças rápidas não se
      // sobrescrevem.
      const current = readCampaignFilters(
        new URLSearchParams(window.location.search),
      )
      const search = mergeCampaignFiltersIntoSearch(
        window.location.search,
        update(current),
      )
      // `push`: cada filtro vira um passo do histórico, para o "voltar" desfazer.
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

  const data = list.status === 'error' ? null : list.data
  const retentionDays = data?.retentionDays ?? DEFAULT_RETENTION_DAYS
  const batchWindowMinutes =
    data?.batchWindowMinutes ?? DEFAULT_BATCH_WINDOW_MINUTES
  const isLoading = list.status === 'loading'

  return (
    <>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t('title')}
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            {t('description')}
          </p>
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
        <p className="pl-5">
          {t('notices.grouping', { minutes: batchWindowMinutes })}
        </p>
        <p className="pl-5">{t('notices.zapi')}</p>
      </aside>

      <CampaignFilterBar
        filters={filters}
        onChange={changeFilters}
        lines={data?.lines ?? []}
        retentionDays={data?.retentionDays}
      />

      <section aria-busy={isLoading} className="flex flex-col gap-4">
        {list.status === 'error' ? (
          <CampanhasError onRetry={() => setAttempt(n => n + 1)} />
        ) : !data ? (
          <CampanhasLoading />
        ) : data.items.length === 0 ? (
          <>
            <CampanhasEmpty />
            {filters.page > 1 && data.total > 0 && (
              <CampaignsPagination
                page={filters.page}
                total={data.total}
                limit={data.limit}
                locale={locale}
                disabled={isLoading}
                onPageChange={page =>
                  changeFilters(current => ({ ...current, page }))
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
              <CampaignsTable items={data.items} locale={locale} />
            </div>
            <CampaignsPagination
              page={filters.page}
              total={data.total}
              limit={data.limit}
              locale={locale}
              disabled={isLoading}
              onPageChange={page =>
                changeFilters(current => ({ ...current, page }))
              }
            />
          </>
        )}
      </section>
    </>
  )
}
