/**
 * `null` = não deu para saber (platform fora, instalação sem vínculo ou app sem
 * integração configurada) e libera: cliente pagante não perde recurso por falha
 * nossa, e instalações de antes do corte seguem como hoje.
 */
export function premiumAllowed(subscriber: boolean | null): boolean {
  return subscriber !== false
}

/** Se a instalação pode usar os recursos Premium do app. */
export type PremiumAccess = (app: {
  appCodeId: string
  spaId?: string | null
}) => Promise<boolean>
