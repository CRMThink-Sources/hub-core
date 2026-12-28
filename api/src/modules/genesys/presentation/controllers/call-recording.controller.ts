import type { Request, Response } from 'express'
import { z } from 'zod'
import { httpResponse } from '@/shared/helpers/http'
import { Controller } from '@/shared/presentation/controller'
import type { GenesysOrgConfigRepository } from '../../domain/repositories/genesys-org-config.repository'
import { genesysError } from '../../errors/catalog'
import {
  GenesysClient,
  type GenesysRecording,
} from '../../infra/clients/genesys.client'
import { resolveAppId } from '../../main/make-genesys-deps'
import type { BitrixMethodCaller } from '@/shared/infra/clients/call-bitrix-idempotent'
import { GENESYS_CALL_ORIGINATOR } from '../../application/register-call-activity'
import { cardReadError } from '../../application/bitrix-denial'

const paramsSchema = z.object({ conversationId: z.string().uuid() })

export type CallRecordingResponse =
  | { status: 'processing' | 'none' }
  | {
      status: 'ready'
      recordings: { id: string; url: string; startTime: string | null }[]
    }

/**
 * Busca a URL a cada abertura do player: a assinatura expira, então ela nunca
 * é gravada no card nem no banco.
 *
 * A credencial do Genesys enxerga a org inteira, então quem decide é o CRM:
 * `userBitrix` usa o token do próprio usuário, e o Bitrix só devolve a
 * atividade da ligação se ele pode ver o card.
 */
export class GetCallRecordingController extends Controller {
  constructor(
    private readonly orgConfigs: GenesysOrgConfigRepository,
    private readonly userBitrix: BitrixMethodCaller | null,
  ) {
    super()
  }

  async perform(req: Request, _res: Response): Promise<httpResponse> {
    const appId = await resolveAppId(req)
    const { conversationId } = paramsSchema.parse(req.params)
    await assertCallVisible(this.userBitrix, conversationId)

    const config = await this.orgConfigs.findByAppId(appId)
    if (!config?.clientId || !config.clientSecret) {
      throw genesysError('genesys.config.not_found')
    }

    const result = await new GenesysClient({
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      region: config.region,
    }).getRecordings(conversationId)

    return this.ok(toResponse(result))
  }
}

type ActivityRow = { ID?: string | number }

async function assertCallVisible(
  userBitrix: BitrixMethodCaller | null,
  conversationId: string,
): Promise<void> {
  if (!userBitrix) throw genesysError('genesys.recording.not_visible')

  let rows: ActivityRow[]
  try {
    const res = (await userBitrix.callMethod('crm.activity.list', {
      filter: {
        ORIGINATOR_ID: GENESYS_CALL_ORIGINATOR,
        ORIGIN_ID: conversationId,
      },
      select: ['ID'],
    })) as ActivityRow[] | { result?: ActivityRow[] }
    rows = Array.isArray(res) ? res : (res?.result ?? [])
  } catch (err) {
    throw cardReadError(err, 'genesys.recording.not_visible')
  }

  if (rows.length === 0) throw genesysError('genesys.recording.not_visible')
}

function toResponse(
  result: Awaited<ReturnType<GenesysClient['getRecordings']>>,
): CallRecordingResponse {
  if (result.status !== 'ready') return result

  const recordings = result.recordings.flatMap(playable)
  return recordings.length > 0
    ? { status: 'ready', recordings }
    : { status: 'processing' }
}

function playable(recording: GenesysRecording) {
  const url = Object.values(recording.mediaUris ?? {}).find(
    m => m.mediaUri,
  )?.mediaUri
  if (!url) return []

  return [{ id: recording.id, url, startTime: recording.startTime ?? null }]
}
