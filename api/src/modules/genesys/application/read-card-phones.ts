import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { genesysError } from '../errors/catalog'
import { isSamePhone } from '../domain/whatsapp-template'
import { cardReadError, isBitrixDenial } from './bitrix-denial'

const ENTITY_BY_TYPE_ID: Record<number, string> = {
  1: 'lead',
  2: 'deal',
  3: 'contact',
  4: 'company',
}
const CONTACT = 3
const COMPANY = 4

type Row = {
  PHONE?: { VALUE?: string }[]
  CONTACT_ID?: string | number | null
  COMPANY_ID?: string | number | null
}

type ContactBinding = { CONTACT_ID?: string | number }

/**
 * Telefones do card lidos com o token do próprio usuário: o Bitrix só devolve
 * o card se ele pode vê-lo, então o mesmo passo confere acesso e número. Mesma
 * regra da aba: lead e negócio somam os telefones de todos os contatos e da
 * empresa vinculados.
 */
export async function readCardPhones(
  userBitrix: BitrixMethodCaller | null,
  ownerTypeId: number,
  ownerId: string,
): Promise<string[]> {
  if (!userBitrix) throw genesysError('genesys.card.not_visible')

  const card = await getEntity(userBitrix, ownerTypeId, ownerId).catch(
    (err: unknown) => {
      throw cardReadError(err, 'genesys.card.not_visible')
    },
  )
  if (!card) throw genesysError('genesys.card.not_visible')

  const entity = ENTITY_BY_TYPE_ID[ownerTypeId]
  if (entity !== 'lead' && entity !== 'deal') return phonesOf(card)

  const contactIds = await readContactIds(userBitrix, entity, ownerId, card)
  const related = [
    ...contactIds.map(id => ({ typeId: CONTACT, id })),
    ...(card.COMPANY_ID
      ? [{ typeId: COMPANY, id: String(card.COMPANY_ID) }]
      : []),
  ]

  const rows = await Promise.all(
    related.map(r =>
      // Contato que o usuário não vê não empresta telefone ao card; Bitrix
      // instável não pode virar "número não é do card".
      getEntity(userBitrix, r.typeId, r.id).catch(orDenied(null)),
    ),
  )

  return [card, ...rows].flatMap(row => (row ? phonesOf(row) : []))
}

/** `CONTACT_ID` do card é só o principal; os demais vêm do vínculo. */
async function readContactIds(
  bitrix: BitrixMethodCaller,
  entity: 'lead' | 'deal',
  id: string,
  card: Row,
): Promise<string[]> {
  const res = (await bitrix
    .callMethod(`crm.${entity}.contact.items.get`, { id })
    .catch(orDenied(null))) as
    | ContactBinding[]
    | { result?: ContactBinding[] }
    | null

  const bindings = Array.isArray(res) ? res : (res?.result ?? [])
  const ids = bindings
    .map(b => (b.CONTACT_ID ? String(b.CONTACT_ID) : ''))
    .filter(Boolean)
  if (card.CONTACT_ID) ids.push(String(card.CONTACT_ID))

  return [...new Set(ids)]
}

function orDenied<T>(fallback: T) {
  return (err: unknown): T => {
    if (isBitrixDenial(err)) return fallback
    throw cardReadError(err, 'genesys.card.not_visible')
  }
}

export function hasPhone(phones: string[], address: string): boolean {
  return phones.some(phone => isSamePhone(phone, address))
}

async function getEntity(
  bitrix: BitrixMethodCaller,
  typeId: number,
  id: string,
): Promise<Row | null> {
  const entity = ENTITY_BY_TYPE_ID[typeId]
  if (!entity) return null

  const res = (await bitrix.callMethod(`crm.${entity}.get`, { id })) as
    | (Row & { result?: Row })
    | null
  return res?.result ?? res ?? null
}

function phonesOf(row: Row): string[] {
  return (row.PHONE ?? [])
    .map(p => p.VALUE?.trim() ?? '')
    .filter(value => value !== '')
}
