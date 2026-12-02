import {
  ActivityRejectedError,
  type ActivityLayout,
  type ConfigurableActivityPublisher,
  type PublishedActivity,
  type SendActivityInput,
} from '../data/contracts/send-activity'
import { bitrixRefusedUntil } from '../infra/bitrix-limits/limit-errors'
import type { BitrixClient } from '../infra/clients/bitrix.client'
import { apiLogger } from '../infra/logger'

/** Ícone ou logo próprio do app na timeline, com o código de sistema que o substitui. */
export type ActivityBrandAsset = {
  code: string
  pngBase64: string
  /** Usado quando o registro no portal falha (ex.: o logo exige administrador). */
  fallbackCode: string
}

export type ActivityBrand = {
  icon: ActivityBrandAsset
  logo: ActivityBrandAsset
}

type AssetKind = 'icon' | 'logo'

type ActivityResponse = {
  result?: { activity?: { id?: number | string } }
  error?: string
  error_description?: string
} | null

type AssetResponse = { error?: string; error_description?: string } | null

/**
 * O registro do ícone e do logo é por portal e dura para sempre, então o resultado
 * fica na memória: uma consulta por portal e por código, e não uma por atividade.
 * Falha vale menos (`FAILED_ASSET_TTL_MS`): o administrador pode corrigir o acesso.
 */
const assetCache = new Map<string, { code: string; until: number }>()
const FAILED_ASSET_TTL_MS = 10 * 60_000

/** Só o código exato, como em `send-bitrix-notificatio.service.ts`. */
const NOT_FOUND_PATTERN = /"error"\s*:\s*"NOT_FOUND"/

/**
 * Erro 4xx do Bitrix: ele leu o pedido e recusou, então nada foi gravado. 429 fica de
 * fora porque é pausa por limite, tratada à parte. Timeout e 5xx não entram: a
 * chamada pode ter gravado a atividade, e repetir duplicaria.
 */
const REJECTION_PATTERN = /Bitrix error: 4(?!29)\d\d\b/

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

const isNotFound = (error: unknown) => NOT_FOUND_PATTERN.test(messageOf(error))

function responseError(response: AssetResponse | ActivityResponse): string {
  return `${response?.error ?? ''} ${response?.error_description ?? ''}`.trim()
}

/**
 * Publica e edita a atividade configurável de um disparo. Age sempre com a credencial
 * da instalação: o método só roda no contexto do app, e só o app que criou a atividade
 * pode editá-la. Quem aparece como executor é o `responsibleId`.
 */
export class BitrixConfigurableActivityService implements ConfigurableActivityPublisher {
  constructor(
    private readonly bitrixClient: Pick<BitrixClient, 'callMethod'>,
    /** Identifica o portal no cache do registro de ícone e logo. */
    private readonly portalKey: string,
    private readonly brand: ActivityBrand,
  ) {}

  async publish(input: SendActivityInput): Promise<PublishedActivity | null> {
    const layout = await this.withBrand(input.layout)

    let response: ActivityResponse
    try {
      response = await this.bitrixClient.callMethod<ActivityResponse>(
        'crm.activity.configurable.add',
        {
          ownerTypeId: input.ownerTypeId,
          ownerId: input.ownerId,
          fields: this.fields(input.responsibleId),
          layout,
        },
      )
    } catch (error) {
      // Pausa ou limite: o Bitrix não executou, e quem chamou adia.
      if (bitrixRefusedUntil(error, Date.now()) !== null) throw error
      if (REJECTION_PATTERN.test(messageOf(error))) {
        throw new ActivityRejectedError(messageOf(error))
      }
      apiLogger.error(
        { ownerTypeId: input.ownerTypeId, ownerId: input.ownerId, err: error },
        'Falha ambígua ao criar a atividade de timeline; não será repetida para não duplicar',
      )
      return null
    }

    if (response?.error) {
      throw new ActivityRejectedError(responseError(response))
    }

    const id = response?.result?.activity?.id
    return id ? { activityId: String(id) } : null
  }

  async update(
    input: Pick<SendActivityInput, 'responsibleId' | 'layout'> &
      PublishedActivity,
  ): Promise<boolean> {
    const layout = await this.withBrand(input.layout)

    let response: ActivityResponse
    try {
      response = await this.bitrixClient.callMethod<ActivityResponse>(
        'crm.activity.configurable.update',
        {
          id: Number(input.activityId),
          fields: this.fields(input.responsibleId),
          layout,
        },
      )
    } catch (error) {
      if (isNotFound(error)) return false
      // Editar é idempotente: o erro sobe e o job tenta de novo.
      throw error
    }

    if (response?.error === 'NOT_FOUND') return false
    if (response?.error) {
      throw new Error(
        `Bitrix crm.activity.configurable.update: ${responseError(response)}`,
      )
    }
    return true
  }

  /**
   * `completed`: a entrada é um registro do que aconteceu, e não uma tarefa pendente
   * para o executor. `isIncomingChannel: 'N'`: é um envio nosso.
   */
  private fields(responsibleId: number | undefined) {
    return {
      typeId: 'CONFIGURABLE',
      completed: true,
      isIncomingChannel: 'N',
      ...(responsibleId ? { responsibleId } : {}),
    }
  }

  /** Troca por código de sistema o que o portal não aceitou registrar. */
  private async withBrand(layout: ActivityLayout): Promise<ActivityLayout> {
    const [icon, logo] = await Promise.all([
      this.assetCode('icon', this.brand.icon),
      this.assetCode('logo', this.brand.logo),
    ])

    return {
      ...layout,
      icon: {
        code:
          layout.icon.code === this.brand.icon.code ? icon : layout.icon.code,
      },
      body: {
        ...layout.body,
        logo: {
          code:
            layout.body.logo.code === this.brand.logo.code
              ? logo
              : layout.body.logo.code,
        },
      },
    }
  }

  /**
   * O código a usar: o do app quando está registrado no portal (consulta e, se faltar,
   * registra), ou o de sistema quando não deu. Nunca lança: ícone não vale perder o
   * registro do envio.
   */
  private async assetCode(
    kind: AssetKind,
    asset: ActivityBrandAsset,
  ): Promise<string> {
    const key = `${this.portalKey}:${kind}:${asset.code}`
    const cached = assetCache.get(key)
    if (cached && cached.until > Date.now()) return cached.code

    const remember = (code: string, until: number) => {
      assetCache.set(key, { code, until })
      return code
    }

    try {
      if (await this.assetExists(kind, asset.code)) {
        return remember(asset.code, Infinity)
      }

      const response = await this.bitrixClient.callMethod<AssetResponse>(
        `crm.timeline.${kind}.add`,
        { code: asset.code, fileContent: asset.pngBase64 },
      )
      if (response?.error) {
        throw new Error(`crm.timeline.${kind}.add: ${responseError(response)}`)
      }
      apiLogger.info(
        { portal: this.portalKey, kind, code: asset.code },
        'Ícone da marca registrado no portal',
      )
      return remember(asset.code, Infinity)
    } catch (error) {
      apiLogger.warn(
        { portal: this.portalKey, kind, code: asset.code, err: error },
        'Ícone da marca não registrado no portal: a atividade usa o código de sistema',
      )
      return remember(asset.fallbackCode, Date.now() + FAILED_ASSET_TTL_MS)
    }
  }

  /** `false` só quando o Bitrix diz que o código não existe; outro erro sobe. */
  private async assetExists(kind: AssetKind, code: string): Promise<boolean> {
    try {
      const response = await this.bitrixClient.callMethod<AssetResponse>(
        `crm.timeline.${kind}.get`,
        { code },
      )
      if (response?.error === 'NOT_FOUND') return false
      if (response?.error) {
        throw new Error(`crm.timeline.${kind}.get: ${responseError(response)}`)
      }
      return true
    } catch (error) {
      if (isNotFound(error)) return false
      throw error
    }
  }
}
