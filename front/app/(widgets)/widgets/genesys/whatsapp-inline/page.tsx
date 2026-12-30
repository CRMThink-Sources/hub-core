'use client'

import { useEffect, useRef } from 'react'
import { WidgetShell } from '../_components/widget-shell'
import type { CardContext } from '../_lib/use-widget-session'
import { fetchCardPhones } from '../_lib/card-phones'
import {
  fetchCardTemplateValues,
  prefillValues,
  type CardTemplateValues,
} from '../_lib/card-template-values'
import {
  getWhatsappTemplates,
  sendWhatsappTemplate,
} from '../_lib/whatsapp-client'
import { apiErrorMessage } from '../_lib/widget-client'
import {
  blockingProblem,
  buildWhatsappLayout,
  PHONE_BLOCK,
  PREVIEW_BLOCK,
  previewBlock,
  selectedTemplate,
  TEMPLATE_BLOCK,
  variableIdOf,
  type WhatsappFormState,
} from '../_lib/whatsapp-layout'

/**
 * POC: envio de template pela barra acima da timeline, na interface nativa do
 * Bitrix (`useBuiltInInterface`). Esta página roda escondida: monta o
 * formulário (telefone, template e variáveis) e reage aos eventos dele.
 */
export default function GenesysWhatsappInlinePage() {
  return (
    <WidgetShell>
      {card => (card ? <InlineForm card={card} /> : null)}
    </WidgetShell>
  )
}

/** Na interface nativa o contexto vem como `entityTypeId`/`entityId`. */
function ownerOf(card: CardContext): { typeId: number; id: string } | null {
  const typeId = Number(card.options.entityTypeId) || card.entityTypeId
  const id = card.options.entityId ?? card.entityId
  return typeId && id ? { typeId, id: String(id) } : null
}

function call(
  command: string,
  params?: unknown,
  callback?: (r: unknown) => void,
) {
  window.BX24?.placement?.call?.(
    command,
    params as Record<string, unknown> | undefined,
    callback,
  )
}

function InlineForm({ card }: { card: CardContext }) {
  const state = useRef<WhatsappFormState>({
    phones: [],
    phone: '',
    templates: [],
    templateId: '',
    values: {},
    showErrors: false,
    sending: false,
    error: null,
  })
  const cardValues = useRef<CardTemplateValues | null>(null)
  // Troca só com resposta do servidor: erro de rede pode ter enviado, e repetir a chave deduplica.
  const idempotencyKey = useRef(crypto.randomUUID())
  // O Bitrix não tem `unbind`: no modo dev o efeito roda duas vezes e um clique enviaria duas.
  const bound = useRef(false)

  useEffect(() => {
    const owner = ownerOf(card)
    const render = () => call('setLayout', buildWhatsappLayout(state.current))
    const patch = (next: Partial<WhatsappFormState>) => {
      state.current = { ...state.current, ...next }
    }

    if (!owner) {
      patch({
        error: 'Abra pelo card de um lead, negócio, contato ou empresa.',
      })
      render()
      return
    }

    let cancelled = false

    void (async () => {
      try {
        const [data, phones, values] = await Promise.all([
          getWhatsappTemplates(),
          fetchCardPhones(owner.typeId, owner.id),
          fetchCardTemplateValues(owner.typeId, owner.id),
        ])
        if (cancelled) return
        cardValues.current = values
        const preferred = phones.find(p => p.type === 'MOBILE') ?? phones[0]
        patch({
          phones,
          phone: preferred?.value ?? '',
          templates: data.templates,
          error: data.configured
            ? null
            : 'O envio de WhatsApp ainda não foi configurado no app Genesys.',
        })
      } catch (e) {
        patch({ error: apiErrorMessage(e, 'Falha ao carregar os templates.') })
      }
      if (!cancelled) render()
    })()

    if (bound.current) {
      return () => {
        cancelled = true
      }
    }
    bound.current = true

    call('bindValueChangeCallback', null, raw => {
      const { id, value } = raw as { id: string; value: string }

      if (id === PHONE_BLOCK) return patch({ phone: value })

      const variableId = variableIdOf(id)
      if (variableId) {
        patch({ values: { ...state.current.values, [variableId]: value } })
        // `setLayout` redesenha tudo e tira o foco do campo a cada tecla.
        const preview = previewBlock(state.current)
        return call('setLayoutItemState', {
          id: PREVIEW_BLOCK,
          visible: preview.visible,
          properties: preview.properties,
        })
      }

      if (id !== TEMPLATE_BLOCK) return

      const template = state.current.templates.find(t => t.id === value)
      patch({
        templateId: value,
        showErrors: false,
        error: null,
        values:
          template && cardValues.current
            ? prefillValues(
                template.variables.map(v => v.id),
                cardValues.current,
              )
            : {},
      })
      render()
    })

    call('bindPrimaryButtonClickCallback', null, () => {
      const current = state.current
      const template = selectedTemplate(current)
      if (current.sending) return
      if (!template || blockingProblem(current)) {
        patch({ showErrors: true })
        return render()
      }

      patch({ sending: true, error: null })
      render()

      void sendWhatsappTemplate({
        idempotencyKey: idempotencyKey.current,
        ownerTypeId: owner.typeId,
        ownerId: owner.id,
        phone: current.phone,
        responseId: template.id,
        parameters: template.variables.map(v => ({
          id: v.id,
          value: (current.values[v.id] ?? '').trim(),
        })),
        campaign: null,
      })
        .then(result => {
          if (result.status === 'pending') {
            patch({
              sending: false,
              error:
                'O envio anterior ainda está em andamento. Aguarde alguns segundos e tente de novo.',
            })
            return render()
          }
          idempotencyKey.current = crypto.randomUUID()
          if (result.status === 'send_unknown') {
            patch({
              sending: false,
              error:
                'Não foi possível confirmar se a mensagem saiu. Confira no Genesys ou com o cliente antes de reenviar.',
            })
            return render()
          }
          // A atividade do envio aparece na timeline: ela é a confirmação.
          patch({
            sending: false,
            templateId: '',
            values: {},
            showErrors: false,
          })
          call('finish')
        })
        .catch((e: unknown) => {
          patch({
            sending: false,
            error: apiErrorMessage(e, 'Não foi possível enviar a mensagem.'),
          })
          render()
        })
    })

    call('bindSecondaryButtonClickCallback', null, () => call('finish'))

    return () => {
      cancelled = true
    }
  }, [card])

  return null
}
