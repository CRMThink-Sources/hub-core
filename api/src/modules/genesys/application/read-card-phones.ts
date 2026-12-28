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
const DEAL = 2

type Row = {
  PHONE?: { VALUE?: string }[]
  CONTACT_ID?: string | number | null
  COMPANY_ID?: string | number | null
}

/**
 * Telefones do card lidos com o token do próprio usuário: o Bitrix só devolve
 * o card se ele pode vê-lo, então o mesmo passo confere acesso e número. Mesma
 * regra da aba: negócio usa o contato principal e a empresa dele.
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

  if (ownerTypeId !== DEAL) return phonesOf(card)

  const related = [
    card.CONTACT_ID ? { typeId: 3, id: String(card.CONTACT_ID) } : null,
    card.COMPANY_ID ? { typeId: 4, id: String(card.COMPANY_ID) } : null,
  ].filter((r): r is { typeId: number; id: string } => r !== null)

  const rows = await Promise.all(
    related.map(r =>
      // Contato que o usuário não vê não empresta telefone ao negócio; Bitrix
      // instável não pode virar "número não é do card".
      getEntity(userBitrix, r.typeId, r.id).catch((err: unknown) => {
        if (isBitrixDenial(err)) return null
        throw cardReadError(err, 'genesys.card.not_visible')
      }),
    ),
  )

  return rows.flatMap(row => (row ? phonesOf(row) : []))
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
