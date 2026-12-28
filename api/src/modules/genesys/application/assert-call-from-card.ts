import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { apiLogger } from '@/shared/infra/logger'
import { genesysError } from '../errors/catalog'
import type { GenesysClient } from '../infra/clients/genesys.client'
import { hasPhone, readCardPhones } from './read-card-phones'
import type { CallActivityInput } from './register-call-activity'

/** Lado do cliente na conversa; agente, fila e URA têm o número da empresa. */
const CUSTOMER_PURPOSES = new Set(['customer', 'external'])

/**
 * A aba manda `conversationId` e card; sem conferir aqui, qualquer usuário
 * prenderia a ligação de outro agente num card que vê e, por ela, ouviria a
 * gravação. Com credencial de servidor o número vem do Genesys, não da aba. No
 * modo só PEF não há gravação nem detalhes a vazar, e valem os números enviados.
 * Genesys fora do ar também cai nos números da aba: a aba não provoca essa
 * falha, e sem isso a ligação ficaria sem registro.
 */
export async function assertCallFromCard(
  deps: {
    userBitrix: BitrixMethodCaller | null
    genesys: Pick<GenesysClient, 'getConversation'> | null
  },
  call: CallActivityInput,
  tabAddresses: (string | null | undefined)[],
): Promise<void> {
  const phones = await readCardPhones(
    deps.userBitrix,
    call.ownerTypeId,
    String(call.ownerId),
  )

  const fromTab = tabAddresses.filter((a): a is string => Boolean(a))
  const addresses = deps.genesys
    ? await conversationAddresses(deps.genesys, call.conversationId).catch(
        (err: unknown) => {
          apiLogger.warn(
            { err, conversationId: call.conversationId },
            'Genesys indisponível ao conferir a ligação: valem os números da aba',
          )
          return fromTab
        },
      )
    : fromTab

  if (!addresses.some(address => hasPhone(phones, address))) {
    throw genesysError('genesys.call.number_mismatch')
  }
}

async function conversationAddresses(
  genesys: Pick<GenesysClient, 'getConversation'>,
  conversationId: string,
): Promise<string[]> {
  const conversation = await genesys.getConversation(conversationId)
  if (!conversation) return []

  return conversation.participants
    .filter(p => CUSTOMER_PURPOSES.has(p.purpose))
    .flatMap(p => [p.address, p.ani, p.dnis])
    .filter((a): a is string => Boolean(a))
}
