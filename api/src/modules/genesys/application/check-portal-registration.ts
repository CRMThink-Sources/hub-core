import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { listPlacementBindings } from '@/shared/infra/clients/ensure-placement-bindings'
import {
  GENESYS_CRM_DETAIL_PLACEMENTS,
  genesysTabs,
} from './build-crm-detail-placement-bind-params'
import { activityTypeExists } from './ensure-genesys-activity-type'

export type PortalRegistration = {
  /** `PLACEMENT (aba)` que o installer deveria ter vinculado e não está no portal. */
  missingPlacements: string[]
  activityTypeRegistered: boolean
  /** Verdadeiro só quando o portal tem tudo que a instalação promete. */
  complete: boolean
}

/** Lido do portal, não da env: a env diz o que deveria estar registrado. */
export async function checkPortalRegistration(
  client: BitrixMethodCaller,
): Promise<PortalRegistration> {
  const bound = await listPlacementBindings(client)

  const missingPlacements = genesysTabs().flatMap(tab =>
    GENESYS_CRM_DETAIL_PLACEMENTS.filter(
      placement =>
        !bound.some(
          entry => entry.placement === placement && entry.handler === tab.url,
        ),
    ).map(placement => `${placement} (${tab.name})`),
  )

  const activityTypeRegistered = await activityTypeExists(client)

  return {
    missingPlacements,
    activityTypeRegistered,
    complete: missingPlacements.length === 0 && activityTypeRegistered,
  }
}
