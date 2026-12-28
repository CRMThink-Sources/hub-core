import { env } from '@/config/env'
import { normalizeBitrixDomain } from '@/shared/infra/clients/normalize-bitrix-domain'

/**
 * Se o portal pode usar as ligações: a flag do ambiente ligada e o domínio na
 * lista (`*` = todos). Lista vazia não libera ninguém, para um deploy sem a
 * variável não abrir o recurso a todos os clientes.
 *
 * `config` é injetável para teste; em produção vem da env.
 */
export function isCallsAllowed(
  domain: string,
  config: { enabled: boolean; portals: string } = {
    enabled: env.thinkzapCallsEnabled,
    portals: env.thinkzapCallsPortals,
  },
): boolean {
  if (!config.enabled) return false

  const normalize = (value: string) =>
    normalizeBitrixDomain(value).toLowerCase()
  const entries = config.portals.split(',').map(normalize).filter(Boolean)

  return entries.includes('*') || entries.includes(normalize(domain))
}
