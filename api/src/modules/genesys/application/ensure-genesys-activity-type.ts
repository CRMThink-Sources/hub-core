import {
  callBitrixIdempotent,
  type BitrixMethodCaller,
} from '@/shared/infra/clients/call-bitrix-idempotent'
import type { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'

/** `PROVIDER_TYPE_ID` das atividades que o conector cria. Contrato — nunca renomear. */
export const GENESYS_ACTIVITY_TYPE_ID = 'GENESYS_INTERACTION'

const GENESYS_ACTIVITY_TYPE_NAME = 'Interação Genesys'

/** Inline porque o Bitrix quer o conteúdo no corpo (`fileData`), não uma URL. */
const GENESYS_ACTIVITY_ICON_SVG =
  'PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0iIzM1NWY5MyI+PHBhdGggZD0iTTYuNiAxMC44YzEuNCAyLjggMy44IDUuMSA2LjYgNi42bDIuMi0yLjJjLjMtLjMuNy0uNCAxLjEtLjIgMS4yLjQgMi41LjYgMy44LjYuNiAwIDEgLjQgMSAxVjIwYzAgLjYtLjQgMS0xIDFDMTAuNiAyMSAzIDEzLjQgMyA0YzAtLjYuNC0xIDEtMWgzLjRjLjYgMCAxIC40IDEgMSAwIDEuMy4yIDIuNi42IDMuOC4xLjQgMCAuOC0uMiAxLjFsLTIuMiAyLjF6Ii8+PC9zdmc+'

type ActivityTypeEntry = { TYPE_ID?: string; typeId?: string }

/** `IS_CONFIGURABLE_TYPE: 'Y'` é obrigatório; sem ele `configurable.add` recusa o tipo. */
export async function ensureGenesysActivityType(
  client: BitrixRestClient,
): Promise<void> {
  if (await activityTypeExists(client)) return

  await callBitrixIdempotent(client, 'crm.activity.type.add', {
    fields: {
      TYPE_ID: GENESYS_ACTIVITY_TYPE_ID,
      NAME: GENESYS_ACTIVITY_TYPE_NAME,
      IS_CONFIGURABLE_TYPE: 'Y',
      ICON_FILE: {
        fileData: ['genesys-activity.svg', GENESYS_ACTIVITY_ICON_SVG],
      },
    },
  })
}

/** Exportada: a tela de setup responde a mesma pergunta pelo mesmo caminho. */
export async function activityTypeExists(
  client: BitrixMethodCaller,
): Promise<boolean> {
  const res = (await client.callMethod('crm.activity.type.list', {})) as
    | ActivityTypeEntry[]
    | { result?: ActivityTypeEntry[] }

  const list = Array.isArray(res) ? res : (res?.result ?? [])

  return list.some(
    entry => (entry.TYPE_ID ?? entry.typeId) === GENESYS_ACTIVITY_TYPE_ID,
  )
}
