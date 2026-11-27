'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { loadStripe } from '@stripe/stripe-js'
import type { Stripe, StripeEmbeddedCheckout } from '@stripe/stripe-js'
import { Button } from '@/components/ui/button'

// `loadStripe` injeta o script e deve rodar uma vez por chave.
const stripeByKey = new Map<string, Promise<Stripe | null>>()

function stripeFor(publishableKey: string): Promise<Stripe | null> {
  let promise = stripeByKey.get(publishableKey)
  if (!promise) {
    promise = loadStripe(publishableKey)
    stripeByKey.set(publishableKey, promise)
  }
  return promise
}

type Props = {
  /** Do mesmo modo (live/test) da chave secreta do platform; vem da API. */
  publishableKey: string
  clientSecret: string
  onClose: () => void
  onComplete: () => void
}

/**
 * Checkout embutido do Stripe. O app roda no iframe do Bitrix, onde a página
 * hospedada do Stripe não monta; o modo embutido cria o próprio frame.
 * Desmontar com `destroy` é obrigatório: um resíduo faz a próxima montagem
 * falhar em silêncio.
 */
export function StripeCheckout({
  publishableKey,
  clientSecret,
  onClose,
  onComplete,
}: Props) {
  const { t } = useTranslation('shared/billing')
  const containerRef = useRef<HTMLDivElement>(null)
  const [erro, setErro] = useState<string | null>(null)
  // Em ref: nas dependências, cada render do pai remontaria o formulário.
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    if (!publishableKey) {
      setErro(t('checkout.semChave'))
      return
    }

    let instancia: StripeEmbeddedCheckout | null = null
    let cancelado = false

    void (async () => {
      try {
        const stripe = await stripeFor(publishableKey)
        if (!stripe) throw new Error(t('checkout.erro'))
        if (cancelado || !containerRef.current) return

        const checkout = await stripe.createEmbeddedCheckoutPage({
          clientSecret,
          onComplete: () => onCompleteRef.current(),
        })
        instancia = checkout
        if (cancelado || !containerRef.current) {
          checkout.destroy()
          return
        }
        checkout.mount(containerRef.current)
      } catch (err: unknown) {
        if (!cancelado) {
          setErro(err instanceof Error ? err.message : t('checkout.erro'))
        }
      }
    })()

    return () => {
      cancelado = true
      instancia?.destroy()
    }
  }, [clientSecret, publishableKey, t])

  return (
    <div className="w-full rounded-xl border border-border bg-card p-6">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <p className="text-base font-semibold text-foreground">
            {t('checkout.titulo')}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('checkout.descricao')}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          {t('checkout.fechar')}
        </Button>
      </div>

      {erro ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {erro}
        </div>
      ) : (
        <div ref={containerRef} className="min-h-[28rem] w-full" />
      )}
    </div>
  )
}
