import type {
  AppInstallContext,
  AppInstaller,
} from '@/shared/domain/app-installer'
import {
  ensurePlacementBindings,
  listPlacementBindings,
} from '@/shared/infra/clients/ensure-placement-bindings'
import { env } from '@/config/env'
import { logger } from '@/shared/infra/logger'
import { GENESYS_APP_CODE_ID } from '../genesys.constants'
import {
  buildGenesysActivityButtonBindParams,
  buildGenesysCrmDetailPlacementBindParams,
  GENESYS_CRM_ACTIVITY_PLACEMENTS,
  GENESYS_CRM_DETAIL_PLACEMENTS,
  genesysTabs,
  type GenesysTab,
} from '../application/build-crm-detail-placement-bind-params'
import { ensureGenesysActivityType } from '../application/ensure-genesys-activity-type'
import { ensureCallCardBindings } from '../application/ensure-call-card-bindings'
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

const GENESYS_PLACEMENTS = new Set<string>([
  ...GENESYS_CRM_DETAIL_PLACEMENTS,
  ...GENESYS_CRM_ACTIVITY_PLACEMENTS,
  'CALL_CARD',
])

/**
 * Remove as abas do app que não são as atuais: handler na raiz de um túnel
 * antigo (que `ownsPath` não reconhece) ou aba desligada pelo ambiente.
 * `placement.get` só devolve as abas deste app, então as de outro app ficam.
 */
async function removeStaleTabs(
  client: AppInstallContext['client'],
  current: string[],
): Promise<void> {
  const keep = new Set(current.filter(Boolean))
  const installed = await listPlacementBindings(client)

  for (const entry of installed) {
    if (!GENESYS_PLACEMENTS.has(entry.placement) || keep.has(entry.handler)) {
      continue
    }
    logger.info(
      { placement: entry.placement, handler: entry.handler },
      'Removendo aba antiga do Genesys',
    )
    await client.callMethod('placement.unbind', {
      PLACEMENT: entry.placement,
      HANDLER: entry.handler,
    })
  }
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

    const { callCard } = env.genesys
    const callCardOn = Boolean(callCard.enabled && callCard.url && env.apiUrl)
    if (callCardOn) {
      // POC: sem o escopo `telephony` no app o Bitrix recusa; o resto já está no ar.
      await ensureCallCardBindings(client, {
        name: callCard.name,
        tabUrl: callCard.url,
        eventUrl: `${env.apiUrl.replace(/\/+$/, '')}/genesys-calls/events/external-call-start`,
      }).catch((err: unknown) =>
        logger.warn(
          { err },
          'Card de chamada do Genesys não registrado — confira o escopo telephony',
        ),
      )
    }

    const { whatsappButton } = env.genesys
    const buttonOn = Boolean(whatsappButton.enabled && whatsappButton.url)
    if (buttonOn) {
      await ensurePlacementBindings(
        client,
        buildGenesysActivityButtonBindParams(whatsappButton),
        [whatsappButton.url],
      ).catch((err: unknown) =>
        logger.warn({ err }, 'Botão de WhatsApp do Genesys não registrado'),
      )
    }

    // As abas atuais já estão no ar: sobra antiga que não sai não derruba nada.
    await removeStaleTabs(client, [
      callTab.url,
      ...otherTabs.map(tab => tab.url),
      ...(callCardOn ? [callCard.url] : []),
      ...(buttonOn ? [whatsappButton.url] : []),
    ]).catch((err: unknown) =>
      logger.warn({ err }, 'Abas antigas do Genesys não removidas'),
    )
  }
}
