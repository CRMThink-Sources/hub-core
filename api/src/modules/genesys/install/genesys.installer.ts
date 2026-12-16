import type {
  AppInstallContext,
  AppInstaller,
} from '@/shared/domain/app-installer'
import { ensurePlacementBindings } from '@/shared/infra/clients/ensure-placement-bindings'
import { env } from '@/config/env'
import { logger } from '@/shared/infra/logger'
import { GENESYS_APP_CODE_ID } from '../genesys.constants'
import {
  buildGenesysCrmDetailPlacementBindParams,
  genesysTabs,
  type GenesysTab,
} from '../application/build-crm-detail-placement-bind-params'
import { ensureGenesysActivityType } from '../application/ensure-genesys-activity-type'
import { genesysError } from '../errors/catalog'

/**
 * Casa pelo caminho exato: o handler de um túnel antigo tem outro host e ficaria
 * no portal. Exato, e não prefixo, porque as duas abas dividem o placement e uma
 * não pode desligar a outra.
 */
const ownsPath =
  (url: string) =>
  (handler: string): boolean => {
    const path = pathOf(url)
    return path.length > 1 && pathOf(handler) === path
  }

function pathOf(url: string): string {
  try {
    return new URL(url).pathname.replace(/\/+$/, '')
  } catch {
    return ''
  }
}

function bindTab(client: AppInstallContext['client'], tab: GenesysTab) {
  return ensurePlacementBindings(
    client,
    buildGenesysCrmDetailPlacementBindParams(tab),
    ownsPath(tab.url),
    // Portais antigos têm a aba como "Genesys"; o nome passou a dizer qual aba é.
    { syncTitle: true },
  )
}

/** Curto porque o agente trabalha no Genesys: sem canal aberto, bot ou robô. */
export class GenesysInstaller implements AppInstaller {
  readonly appCode = GENESYS_APP_CODE_ID

  async install({ client }: AppInstallContext): Promise<void> {
    // Sem placement o app instala cego: nada aparece no card.
    if (!env.genesys.placement.url) {
      throw genesysError('genesys.config.missing_placement_url')
    }

    const [callTab, ...otherTabs] = genesysTabs()

    await bindTab(client, callTab)
    await ensureGenesysActivityType(client)

    // A telefonia já está registrada: falha numa aba extra não derruba a instalação.
    for (const tab of otherTabs) {
      await bindTab(client, tab).catch((err: unknown) =>
        logger.warn(
          { err, handler: tab.url },
          'Aba extra do Genesys não registrada — reinstalar refaz',
        ),
      )
    }
  }
}
