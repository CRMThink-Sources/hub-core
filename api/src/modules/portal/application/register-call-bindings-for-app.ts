import { prisma } from '@/config/prisma.js'
import { env } from '@/config/env'
import { thinkzapAppCodeId } from '@/shared/app-catalog/app-catalog'
import { ensureCallBindings } from '@/modules/thinkzap/application/calls/ensure-call-bindings'
import {
  PortalAppNotFoundError,
  ThinkzapNotInstalledError,
} from '../domain/errors/portal-domain.errors'
import { resolveBitrixClientForApp } from './resolve-bitrix-client-for-app'

export type RegisterCallBindingsForAppOutput = {
  /** `disabled`: o ambiente não tem as ligações ligadas, e nada foi registrado. */
  result: 'registered' | 'disabled'
}

/**
 * Registra no portal de uma instalação o que o instalador registraria das
 * ligações (página de fundo, aba do cartão e evento do clique), sem reinstalar o
 * app. Pode ser repetida.
 */
export async function registerCallBindingsForApp(
  appId: string,
): Promise<RegisterCallBindingsForAppOutput> {
  const app = await prisma.app.findUnique({
    where: { id: appId },
    select: { appCodeId: true },
  })
  if (!app) throw new PortalAppNotFoundError()
  if (app.appCodeId !== thinkzapAppCodeId()) {
    throw new ThinkzapNotInstalledError()
  }

  const pageUrl = env.bitrix.calls?.pageUrl ?? ''
  const apiUrl = env.bitrix.calls?.apiUrl ?? ''
  if (!env.thinkzapCallsEnabled || !pageUrl || !apiUrl) {
    return { result: 'disabled' }
  }

  const { client } = await resolveBitrixClientForApp(appId)
  await ensureCallBindings(client, { enabled: true, pageUrl, apiUrl })

  return { result: 'registered' }
}
