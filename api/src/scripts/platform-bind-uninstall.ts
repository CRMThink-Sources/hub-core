import 'dotenv/config'

import { env } from '@/config/env'
import { CLICKSIGN_APP_CODE_ID } from '@/modules/clicksign/clicksign.constants'
import { IMPORTSHEET_APP_CODE_ID } from '@/modules/importsheet/importsheet.constants'
import { prisma } from '@/config/prisma.js'
import { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'
import { ensureEventBindings } from '@/shared/infra/clients/ensure-event-bindings'
import { getPlatformApps } from '@/shared/platform/platform-apps'
import { parseInstallationId } from '@/shared/platform/platform-bitrix-token'

/**
 * Liga o ONAPPUNINSTALL das instalações importadas no platform ao handler do
 * platform. A importação não passa pelo instalador e o platform não tem o
 * application_token delas: sem este bind, desinstalar o app não chega lá.
 *
 * Uso: yarn platform:bind-uninstall --app importsheet|clicksign [--apply]
 * Sem --apply só lista o que faria. Idempotente: o bind confere antes.
 * Rodar depois da importação no platform (o token vem de lá).
 */

const APPS: Record<string, string> = {
  importsheet: IMPORTSHEET_APP_CODE_ID,
  clicksign: CLICKSIGN_APP_CODE_ID,
}

function parseArgs() {
  const args = process.argv.slice(2)
  const slug = args[args.indexOf('--app') + 1] ?? ''
  return {
    appCode: args.includes('--app') ? APPS[slug] : undefined,
    apply: args.includes('--apply'),
  }
}

async function main() {
  const { appCode, apply } = parseArgs()
  if (!appCode) {
    console.error(
      'Informe o app: --app importsheet ou --app clicksign (e --apply para executar).',
    )
    process.exitCode = 1
    return
  }

  const platformApps = getPlatformApps()
  if (!platformApps.isConfigured(appCode)) {
    console.error(
      `Platform não configurado para ${appCode}: defina PLATFORM_URL e a apiKey do app.`,
    )
    process.exitCode = 1
    return
  }
  const platform = platformApps.client(appCode)
  const handler = `${env.platform.url}/bitrix/events/${platformApps.platformAppCode(appCode)}`

  const apps = await prisma.app.findMany({
    where: { appCodeId: appCode, status: 'ACTIVE' },
    include: { domain: true },
  })

  console.log(
    `${apps.length} instalação(ões) ativa(s) de ${appCode}. Handler: ${handler}. Modo: ${apply ? 'APPLY' : 'dry-run'}.`,
  )

  let bound = 0
  let skipped = 0
  let failed = 0

  for (const app of apps) {
    const installationId = parseInstallationId(app.spaId)
    const label = `${app.domain.name} (app ${app.id}, installation ${app.spaId ?? '-'})`
    if (installationId === null) {
      skipped++
      console.log(`PULADA  ${label}: sem spa_id`)
      continue
    }
    if (!apply) {
      console.log(`FARIA   ${label}`)
      continue
    }

    try {
      const token = await platform.getToken(installationId)
      await ensureEventBindings(
        new BitrixRestClient(app.domain.name, token.accessToken),
        [{ event: 'ONAPPUNINSTALL', handler }],
      )
      bound++
      console.log(`OK      ${label}`)
    } catch (error) {
      failed++
      // Só a mensagem: o erro do axios leva a URL com o token.
      console.log(
        `FALHOU  ${label}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  console.log(
    `Fim. ligadas=${bound} puladas=${skipped} falhas=${failed}${apply ? '' : ' (dry-run)'}`,
  )
  if (failed > 0) process.exitCode = 1
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => void prisma.$disconnect())
