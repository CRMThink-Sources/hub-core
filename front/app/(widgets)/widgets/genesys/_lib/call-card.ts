/** `PLACEMENT_OPTIONS` do `CALL_CARD`, já limpo. */
export type CallCardContext = {
  callId: string
  phone: string
  outgoing: boolean
  /** `crm.enum.ownertype`; `null` quando a ligação não tem entidade no CRM. */
  ownerTypeId: number | null
  ownerId: string | null
}

const OWNER_TYPE_BY_NAME: Record<string, number> = {
  LEAD: 1,
  DEAL: 2,
  CONTACT: 3,
  COMPANY: 4,
}

/** A doc diz número; o evento do clique manda o nome (`CONTACT`): aceita os dois. */
export function ownerTypeIdOf(raw: string | undefined): number | null {
  const value = (raw ?? '').trim().toUpperCase()
  if (!value) return null
  if (/^\d+$/.test(value)) return Number(value) > 0 ? Number(value) : null
  return OWNER_TYPE_BY_NAME[value] ?? null
}

export function parseCallCardOptions(
  options: Record<string, string>,
): CallCardContext | null {
  const callId = options.CALL_ID
  const phone = options.PHONE_NUMBER
  if (!callId || !phone) return null

  const ownerTypeId = ownerTypeIdOf(options.CRM_ENTITY_TYPE)
  const ownerId =
    options.CRM_ENTITY_ID && options.CRM_ENTITY_ID !== '0'
      ? options.CRM_ENTITY_ID
      : null

  return {
    callId,
    phone,
    // O Bitrix escreve `outcoming`.
    outgoing: options.CALL_DIRECTION !== 'incoming',
    ownerTypeId: ownerId ? ownerTypeId : null,
    ownerId: ownerTypeId ? ownerId : null,
  }
}

/** Status do `telephony.externalCall.finish`: 200 atendida, 304 não atendida. */
export function finishStatusCode(connected: boolean): '200' | '304' {
  return connected ? '200' : '304'
}

const DIALED_PREFIX = 'genesys-call-card-dialed:'

/**
 * A aba recarrega quando o agente troca de aba no card e volta: sem a marca, o
 * mesmo clique discaria duas vezes.
 */
export function wasDialed(storage: Storage, callId: string): boolean {
  return storage.getItem(`${DIALED_PREFIX}${callId}`) !== null
}

export function markDialed(storage: Storage, callId: string): void {
  storage.setItem(`${DIALED_PREFIX}${callId}`, String(Date.now()))
}
