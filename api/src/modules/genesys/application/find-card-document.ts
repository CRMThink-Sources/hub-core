import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import type { IdentityIndexRepository } from '../domain/repositories/identity.repository'

const DEAL = 2
const CONTACT = 3
const COMPANY = 4

type DealRow = { COMPANY_ID?: string | number; CONTACT_ID?: string | number }

/**
 * Documento do card pelo índice de identidade, que já sabe onde o portal guarda
 * CPF/CNPJ. Negócio não tem documento: vale o da empresa, depois o do contato.
 * CNPJ antes de CPF — o atributo do disparo é `hsm_cnpj`.
 */
export async function findCardDocument(
  deps: { bitrix: BitrixMethodCaller; identities: IdentityIndexRepository },
  appId: string,
  ownerTypeId: number,
  ownerId: string,
): Promise<string | null> {
  const owners =
    ownerTypeId === DEAL
      ? await dealOwners(deps.bitrix, ownerId)
      : [{ typeId: ownerTypeId, id: ownerId }]

  const entries = (
    await Promise.all(
      owners.map(o => deps.identities.findByEntity(appId, o.typeId, o.id)),
    )
  ).flat()

  return (
    entries.find(e => e.docType === 'CNPJ')?.docNormalized ??
    entries[0]?.docNormalized ??
    null
  )
}

async function dealOwners(
  bitrix: BitrixMethodCaller,
  dealId: string,
): Promise<{ typeId: number; id: string }[]> {
  const res = (await bitrix.callMethod('crm.deal.get', { id: dealId })) as
    | (DealRow & { result?: DealRow })
    | undefined
  const deal = res?.result ?? res

  const owners: { typeId: number; id: string }[] = []
  if (deal?.COMPANY_ID && String(deal.COMPANY_ID) !== '0') {
    owners.push({ typeId: COMPANY, id: String(deal.COMPANY_ID) })
  }
  if (deal?.CONTACT_ID && String(deal.CONTACT_ID) !== '0') {
    owners.push({ typeId: CONTACT, id: String(deal.CONTACT_ID) })
  }
  return owners
}
