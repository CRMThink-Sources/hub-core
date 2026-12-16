import type { GenesysClient } from '../infra/clients/genesys.client'

/**
 * Conjunto fixo, vazio quando não há dado: a conversa do envio é reaproveitada
 * nos disparos seguintes para o mesmo número, e o PATCH só troca as chaves
 * enviadas — chave omitida carregaria o valor do disparo anterior.
 */
export function buildDispatchAttributes(input: {
  templateName: string
  campaign: string | null
  document: string | null
  responsible: string | null
}): Record<string, string> {
  return {
    hsm_template: input.templateName,
    hsm_campanha: input.campaign ?? '',
    hsm_cnpj: input.document ?? '',
    hsm_responsavel: input.responsible ?? '',
  }
}

export type SaveAttributesOutcome = 'saved' | 'participant_missing'

/** `hsm_message_id` é o que o fluxo de entrada usa para saber que é o último disparo. */
export async function saveDispatchAttributes(
  genesys: Pick<
    GenesysClient,
    'getMessagingConversation' | 'patchParticipantAttributes'
  >,
  input: {
    conversationId: string
    messageId: string
    attributes: Record<string, string>
  },
): Promise<SaveAttributesOutcome> {
  const conversation = await genesys.getMessagingConversation(
    input.conversationId,
  )
  const customer = conversation?.participants.find(
    p => p.purpose === 'customer',
  )
  if (!customer) return 'participant_missing'

  await genesys.patchParticipantAttributes(input.conversationId, customer.id, {
    hsm_message_id: input.messageId,
    ...input.attributes,
  })

  return 'saved'
}
