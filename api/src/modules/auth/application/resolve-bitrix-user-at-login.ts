import { BitrixRestClient } from '@/shared/infra/clients/bitrix-rest.client'
import { normalizeBitrixDomain } from '@/shared/infra/clients/normalize-bitrix-domain'

export type ResolvedBitrixUser = {
  bitrixUserId: string
  displayName: string | null
  email: string | null
  isBitrixAdmin: boolean
  bitrixDepartmentIds: string[]
}

type BitrixProfile = {
  ID?: string | number
  ADMIN?: boolean | string
  NAME?: string
  LAST_NAME?: string
}

type BitrixCurrentUser = {
  EMAIL?: string
  UF_DEPARTMENT?: unknown
}

const RETRY_DELAY_MS = 300

/** O Bitrix não respondeu ao `profile`: falha dele, não do pedido de login. */
export class BitrixUserUnavailableError extends Error {
  constructor(cause: unknown) {
    super(
      `Não foi possível obter o usuário do Bitrix24 (profile): ${
        cause instanceof Error ? cause.message : String(cause)
      }`,
    )
    this.name = 'BitrixUserUnavailableError'
  }
}

/**
 * Resolve o usuário do Bitrix24 no login. Id e admin vêm do `profile` com o
 * token do próprio usuário: o que o iframe manda é declarado pelo cliente e
 * decidiria de quem é a sessão. `profile` só exige o escopo `basic`, que todo
 * app tem; `user.current` exige `user` e serve só para e-mail e departamentos.
 */
export async function resolveBitrixUserAtLogin(params: {
  domain: string
  accessToken: string
  bitrixUserNameFallback?: string
  bitrixUserEmailFallback?: string
  bitrixDepartmentIdsFallback?: string[]
}): Promise<ResolvedBitrixUser> {
  const client = new BitrixRestClient(
    normalizeBitrixDomain(params.domain),
    params.accessToken,
  )

  const [profile, current] = await Promise.all([
    fetchProfile(client),
    fetchCurrentUserDetails(client),
  ])

  const bitrixUserId = profile.ID != null ? String(profile.ID) : ''
  if (!bitrixUserId) {
    // `profile` devolve `[]` para usuário inativo.
    throw new Error('Não foi possível obter o usuário do Bitrix24 (profile)')
  }

  const restName =
    [profile.NAME, profile.LAST_NAME].filter(Boolean).join(' ') || undefined
  const displayName = restName ?? params.bitrixUserNameFallback ?? null

  const email = current.EMAIL || params.bitrixUserEmailFallback || null

  const rawDepts = current.UF_DEPARTMENT
  let bitrixDepartmentIds: string[] = params.bitrixDepartmentIdsFallback ?? []
  if (Array.isArray(rawDepts) && rawDepts.length > 0) {
    bitrixDepartmentIds = rawDepts.map(String).filter(Boolean)
  }

  return {
    bitrixUserId,
    displayName,
    email,
    // Documentado como booleano; `"Y"` cobre portal que devolva o formato antigo.
    isBitrixAdmin: profile.ADMIN === true || profile.ADMIN === 'Y',
    bitrixDepartmentIds,
  }
}

/** Segunda tentativa cobre limite de requisições e rede; depois disso o login falha. */
async function fetchProfile(client: BitrixRestClient): Promise<BitrixProfile> {
  for (let attempt = 1; ; attempt++) {
    try {
      const raw = await client.callMethod('profile', {})
      return (
        raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
      ) as BitrixProfile
    } catch (err) {
      if (attempt >= 2) throw new BitrixUserUnavailableError(err)
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS))
    }
  }
}

/** Sem o escopo `user` falha sempre: e-mail e departamentos ficam com o do iframe. */
async function fetchCurrentUserDetails(
  client: BitrixRestClient,
): Promise<BitrixCurrentUser> {
  try {
    const raw = await client.callMethod('user.current', {})
    return (raw && typeof raw === 'object' ? raw : {}) as BitrixCurrentUser
  } catch (err) {
    console.warn(
      '[resolveBitrixUserAtLogin] user.current falhou, e-mail e departamentos do iframe:',
      err instanceof Error ? err.message : err,
    )
    return {}
  }
}
