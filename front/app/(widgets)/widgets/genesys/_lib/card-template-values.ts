import { fetchPrimaryContactId, getEntity, type EntityRow } from './card-phones'

const LEAD = 1
const DEAL = 2
const CONTACT = 3
const COMPANY = 4

export type CardTemplateValues = {
  personName: string
  companyName: string
  userName: string
}

/**
 * Pré-preenche as variáveis do template a partir do card. Mapeamento fixo do
 * template de prospecção: {{1}} cliente, {{2}} quem envia, {{3}} empresa. O
 * usuário revisa antes de enviar.
 */
export async function fetchCardTemplateValues(
  entityTypeId: number,
  entityId: string,
): Promise<CardTemplateValues> {
  const [row, userName] = await Promise.all([
    getEntity(entityTypeId, entityId),
    fetchCurrentUserName(),
  ])

  let person: EntityRow | null = null
  let company: EntityRow | null = null

  if (entityTypeId === LEAD && row) {
    // Lead de cliente existente costuma ter o nome só no contato vinculado.
    person = row.NAME ? row : await fetchContact(entityTypeId, entityId, row)
  } else if (entityTypeId === CONTACT) {
    person = row
    if (row?.COMPANY_ID)
      company = await getEntity(COMPANY, String(row.COMPANY_ID))
  } else if (entityTypeId === COMPANY) {
    company = row
  } else if (entityTypeId === DEAL && row) {
    ;[person, company] = await Promise.all([
      fetchContact(entityTypeId, entityId, row),
      row.COMPANY_ID ? getEntity(COMPANY, String(row.COMPANY_ID)) : null,
    ])
  }

  return {
    personName: firstName(person),
    companyName:
      company?.TITLE ?? (entityTypeId === LEAD ? row?.COMPANY_TITLE : '') ?? '',
    userName,
  }
}

async function fetchContact(
  entityTypeId: number,
  entityId: string,
  row: EntityRow,
): Promise<EntityRow | null> {
  const id = await fetchPrimaryContactId(entityTypeId, entityId, row)
  return id ? getEntity(CONTACT, id) : null
}

/** Template de prospecção abre com "Olá, {{1}}": primeiro nome soa natural. */
function firstName(row: EntityRow | null): string {
  return (row?.NAME ?? '').trim().split(/\s+/)[0] ?? ''
}

function fetchCurrentUserName(): Promise<string> {
  return new Promise(resolve => {
    if (!window.BX24?.callMethod) {
      resolve('')
      return
    }

    window.BX24.callMethod('user.current', {}, result => {
      if (result.error?.()) {
        resolve('')
        return
      }
      const user = result.data?.() as
        | { NAME?: string; LAST_NAME?: string }
        | undefined
      resolve([user?.NAME, user?.LAST_NAME].filter(Boolean).join(' ').trim())
    })
  })
}

export function prefillValues(
  variableIds: string[],
  values: CardTemplateValues,
): Record<string, string> {
  const byPosition: Record<string, string> = {
    '1': values.personName,
    '2': values.userName,
    '3': values.companyName,
  }
  return Object.fromEntries(variableIds.map(id => [id, byPosition[id] ?? '']))
}
