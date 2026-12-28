import { makeGetAplicationContext } from '@/modules/application/main/make-get-aplication-context'
import { findLineItemByInstanceId } from '@/modules/thinkzap/application/helpers/resolve-settings-by-instance-id'
import { ProcessCallEvent } from '@/modules/thinkzap/application/calls/process-call-event'
import { BitrixTelephonyGateway } from '@/modules/thinkzap/infra/calls/bitrix-telephony.gateway'
import { PrismaCallRepository } from '@/modules/thinkzap/infra/persistence/repositories/prisma-call.repository'
import { thinkzapAppCodeId } from '@/shared/app-catalog/app-catalog'
import { BitrixClient } from '@/shared/infra/clients/bitrix.client'
import { PrismaCredentialRepository } from '@/shared/infra/persistence/repositories/prisma-credential.repository'
import { PrismaDomainRepository } from '@/shared/infra/persistence/repositories/prisma-domain.repository'
import { PrismaInstalledAppRepository } from '@/shared/infra/persistence/repositories/prisma-installed-app.repository'

export function makeProcessCallEvent(): ProcessCallEvent {
  const getAplicationContext = makeGetAplicationContext()

  return new ProcessCallEvent({
    calls: new PrismaCallRepository(),
    async openSession(appId) {
      const app = await new PrismaInstalledAppRepository().getById(appId)
      if (!app) return null
      const domain = await new PrismaDomainRepository().getDomainById(
        app.domainId,
      )
      const credential = await new PrismaCredentialRepository().get({ appId })
      if (!domain || !credential) return null

      return {
        telephony: new BitrixTelephonyGateway(
          new BitrixClient({
            bitrixCredential: credential,
            domain: domain.name,
          }),
        ),
        async lineSettings(instanceId) {
          const line = await findLineItemByInstanceId(
            { instanceId, domainId: domain.id, appCode: thinkzapAppCodeId() },
            getAplicationContext,
          )
          return line?.settings ?? null
        },
      }
    },
  })
}
