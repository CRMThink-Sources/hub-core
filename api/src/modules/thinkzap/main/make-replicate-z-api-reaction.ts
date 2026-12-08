import { env } from '@/config/env'
import { redisConnection } from '@/queue/redis-connection'
import { thinkzapAppCodeId } from '@/shared/app-catalog/app-catalog'
import { BitrixClient } from '@/shared/infra/clients/bitrix.client'
import { PrismaCredentialRepository } from '@/shared/infra/persistence/repositories/prisma-credential.repository'
import { PrismaDomainRepository } from '@/shared/infra/persistence/repositories/prisma-domain.repository'
import { PrismaInstalledAppRepository } from '@/shared/infra/persistence/repositories/prisma-installed-app.repository'
import { makeGetAplicationContext } from '@/modules/application/main/make-get-aplication-context'
import { ensureBitrixBotId } from '@/modules/thinkzap/application/ensure-bitrix-bot-id'
import { findLineItemByInstanceId } from '@/modules/thinkzap/application/helpers/resolve-settings-by-instance-id'
import {
  ReplicateZApiReactionToBitrix,
  type ReactionBitrixSession,
} from '@/modules/thinkzap/application/replicate-z-api-reaction-to-bitrix.use-case'
import { BitrixMessageReactionAdapter } from '@/modules/thinkzap/infra/adapters/bitrix-message-reaction.adapter'
import { PrismaInstanceRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-instance.repository'
import { PrismaThinkzapMessageRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-thinkzap-message.repository'

/**
 * Monta a reação do WhatsApp → Bitrix com as dependências reais.
 *
 * A sessão do Bitrix só é aberta **depois** de a mensagem reagida ter sido achada e o
 * emoji ter equivalente (o caso de uso a pede nesse ponto), para que reação descartada
 * não custe leitura de credencial nem chamada ao Bitrix.
 */
export function makeReplicateZApiReactionToBitrix(): ReplicateZApiReactionToBitrix {
  const getAplicationContext = makeGetAplicationContext()
  const domainRepo = new PrismaDomainRepository()
  const appRepo = new PrismaInstalledAppRepository()
  const credentialRepo = new PrismaCredentialRepository()

  const openBitrixSession = async (
    domainId: string,
  ): Promise<ReactionBitrixSession | null> => {
    const domain = await domainRepo.getDomainById(domainId)
    if (!domain) return null

    const installedApp = await appRepo.getByAppCodeAndDomainId(
      thinkzapAppCodeId(),
      domainId,
    )
    if (!installedApp) return null

    const app = await appRepo.getById(installedApp.id)
    if (!app) return null

    const credential = await credentialRepo.get({ appId: app.id })
    if (!credential) return null

    const bitrixClient = new BitrixClient({
      bitrixCredential: credential,
      domain: domain.name,
    })

    return {
      domainName: domain.name,
      reactions: new BitrixMessageReactionAdapter(bitrixClient),
      // Mesma resolução (e mesmo cache Redis) dos avisos ao operador.
      resolveBotId: () =>
        ensureBitrixBotId(
          bitrixClient,
          redisConnection,
          domain.name,
          env.appCodes.thinkzap,
        ),
    }
  }

  return new ReplicateZApiReactionToBitrix({
    instanceRepo: new PrismaInstanceRepository(),
    findLine: input => findLineItemByInstanceId(input, getAplicationContext),
    messageRepo: new PrismaThinkzapMessageRepository(),
    openBitrixSession,
  })
}
