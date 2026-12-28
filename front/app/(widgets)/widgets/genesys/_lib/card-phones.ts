export type CardPhone = {
  value: string
  /** `WORK`, `MOBILE`… como o Bitrix devolve. */
  type: string
  /** De quem é o número, quando não é do próprio card. */
  owner?: string
}

type PhoneField = { VALUE?: string; VALUE_TYPE?: string }

export type EntityRow = {
  PHONE?: PhoneField[]
  TITLE?: string
  COMPANY_TITLE?: string
  NAME?: string
  LAST_NAME?: string
  CONTACT_ID?: string | number
  COMPANY_ID?: string | number
}

const METHOD_BY_ENTITY_TYPE: Record<number, string> = {
  1: 'crm.lead.get',
  2: 'crm.deal.get',
  3: 'crm.contact.get',
  4: 'crm.company.get',
}

const DEAL = 2

/** Telefones do card, lidos pelo BX24 — o widget não passa pelo nosso backend. */
export async function fetchCardPhones(
  entityTypeId: number,
  entityId: string,
): Promise<CardPhone[]> {
  const row = await getEntity(entityTypeId, entityId)
  if (!row) return []

  // Negócio não tem telefone próprio: quem tem é o contato ou a empresa dele.
  if (entityTypeId === DEAL) return fetchDealPhones(row)

  return normalize(row.PHONE ?? [])
}

async function fetchDealPhones(deal: EntityRow): Promise<CardPhone[]> {
  const related: { typeId: number; id: string }[] = []

  if (deal.CONTACT_ID) related.push({ typeId: 3, id: String(deal.CONTACT_ID) })
  if (deal.COMPANY_ID) related.push({ typeId: 4, id: String(deal.COMPANY_ID) })

  const phones: CardPhone[] = []

  for (const { typeId, id } of related) {
    const row = await getEntity(typeId, id)
    if (!row) continue

    const owner = displayNameOf(row)
    phones.push(...normalize(row.PHONE ?? []).map(p => ({ ...p, owner })))
  }

  return dedupe(phones)
}

export function getEntity(
  entityTypeId: number,
  entityId: string,
): Promise<EntityRow | null> {
  const method = METHOD_BY_ENTITY_TYPE[entityTypeId]

  return new Promise(resolve => {
    if (!method || !window.BX24?.callMethod) {
      resolve(null)
      return
    }

    window.BX24.callMethod(method, { id: entityId }, result => {
      if (result.error?.()) {
        resolve(null)
        return
      }

      resolve((result.data?.() as EntityRow | undefined) ?? null)
    })
  })
}

function displayNameOf(row: EntityRow): string {
  return (
    row.TITLE ??
    [row.NAME, row.LAST_NAME].filter(Boolean).join(' ').trim() ??
    ''
  )
}

/**
 * Descarta duplicata pelos dígitos: o cadastro repete o mesmo número com
 * formatos diferentes, e a medição achou campos com o valor repetido oito vezes.
 */
function normalize(phones: PhoneField[]): CardPhone[] {
  return dedupe(
    phones.map(phone => ({
      value: (phone.VALUE ?? '').trim(),
      type: phone.VALUE_TYPE ?? 'WORK',
    })),
  )
}

function dedupe(phones: CardPhone[]): CardPhone[] {
  const seen = new Set<string>()
  const result: CardPhone[] = []

  for (const phone of phones) {
    const digits = phone.value.replace(/\D/g, '')
    if (digits.length < 8 || seen.has(digits)) continue

    seen.add(digits)
    result.push(phone)
  }

  return result
}

const TYPE_LABEL: Record<string, string> = {
  WORK: 'Trabalho',
  MOBILE: 'Celular',
  HOME: 'Residencial',
  FAX: 'Fax',
  PAGER: 'Pager',
  MAILING: 'Correspondência',
  OTHER: 'Outro',
}

export function phoneTypeLabel(type: string): string {
  return TYPE_LABEL[type] ?? type
}

/** `(47) 92001-2905` para número brasileiro; o resto sai em E.164. */
export function formatPhone(raw: string): string {
  const dialable = toDialable(raw)
  const match = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(dialable)

  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : dialable
}

/** Mesma ligação? O softphone devolve E.164; o cadastro, qualquer formato. */
export function isSameNumber(cardValue: string, callAddress: string): boolean {
  const call = callAddress.replace(/\D/g, '')
  return call.length > 0 && toDialable(cardValue).slice(1) === call
}

/** A ligação é deste card? Qualquer endereço dela batendo com um telefone basta. */
export function matchesCardPhone(
  phones: CardPhone[],
  callAddresses: (string | null | undefined)[],
): boolean {
  return callAddresses.some(
    address => address && phones.some(p => isSameNumber(p.value, address)),
  )
}

/**
 * E.164 com DDI do Brasil quando o cadastro veio sem. Cadastro costuma trazer
 * o zero de longa distância (`047...`) ou o `00` internacional.
 */
export function toDialable(raw: string): string {
  const digits = raw.replace(/\D/g, '')

  if (raw.trim().startsWith('+')) return `+${digits}`
  if (digits.startsWith('00')) return `+${digits.slice(2)}`

  const national = digits.replace(/^0+/, '')
  if (national.startsWith('55') && national.length >= 12) return `+${national}`

  return `+55${national}`
}
