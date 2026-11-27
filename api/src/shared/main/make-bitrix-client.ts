import { BitrixClient } from '@/shared/infra/clients/bitrix.client'
import { PrismaCredentialRepository } from '@/shared/infra/persistence/repositories/prisma-credential.repository'
import { PrismaDomainRepository } from '@/shared/infra/persistence/repositories/prisma-domain.repository'
import { PrismaInstalledAppRepository } from '@/shared/infra/persistence/repositories/prisma-installed-app.repository'
import { Request } from 'express'
import { BitrixBiConnectorClient } from '../infra/clients/bitrix-biconnector.client'
import { PrismaAvailableAppRepository } from '../infra/persistence/repositories/prisma-available-app.repository'
import { BitrixDiskClient } from '../infra/clients/bitrix-disk'
import type { InstalledApp } from '../domain/entities/installed-app'
import { getPlatformApps } from '../platform/platform-apps'
import { resolvePlatformBitrixToken } from '../platform/platform-bitrix-token'

const credentialRepo = new PrismaCredentialRepository()
const installedAppRepo = new PrismaInstalledAppRepository()
const availableAppRepo = new PrismaAvailableAppRepository()
const domainRepo = new PrismaDomainRepository()

/**
 * App gerido pelo platform usa o token de lá, nunca a credencial do hub-core:
 * ela deixa de ser renovada aqui e fica velha. `null` = app não gerido.
 */
async function makePlatformBitrixClient(
  app: InstalledApp,
  domainName: string,
  client: ClientType,
): Promise<BitrixClient | null> {
  const platformApps = getPlatformApps()
  if (!platformApps.isManaged(app.appCodeId)) return null
  if (client !== 'bitrix') {
    throw new Error(
      `Cliente Bitrix '${client}' não suporta token do platform (app ${app.appCodeId}).`,
    )
  }
  const token = await resolvePlatformBitrixToken(platformApps, app)
  if (!token) return null
  return new BitrixClient({
    domain: domainName,
    accessToken: token.accessToken,
    refreshAccessToken: token.refresh,
  })
}

export const makeBitrixClient = async (
  req: Request,
  client: ClientType = 'bitrix',
): Promise<BitrixClient> => {
  const { domainId, appId } = req

  if (!domainId || !appId) {
    throw new Error('Domain ID and app ID are required')
  }

  const domain = await domainRepo.getDomainById(domainId)

  const app = await installedAppRepo.getByAppCodeAndDomainId(appId, domainId)

  if (!domain || !app) {
    throw new Error('App not found')
  }

  const platformClient = await makePlatformBitrixClient(
    app,
    domain.name,
    client,
  )
  if (platformClient) return platformClient

  const credential = await credentialRepo.get({ appId: app?.id })

  if (!credential) {
    throw new Error('Domain or credential not found')
  }
  const Client = clients[client as keyof typeof clients]

  if (!Client) {
    throw new Error('Client not found')
  }
  if (client === 'bitrix') {
    return new BitrixClient({
      bitrixCredential: credential,
      domain: domain?.name,
    })
  }
  const bitrixClient = new Client(credential, domain?.name)
  return bitrixClient
}

export const makeBitrixClientByAppId = async (
  appId: string,
  client: ClientType = 'bitrix',
): Promise<BitrixClient | BitrixBiConnectorClient> => {
  const app = await installedAppRepo.getById(appId)
  if (!app) throw new Error('App not found')

  const domain = await domainRepo.getDomainById(app.domainId)
  if (!domain) throw new Error('Domain not found')

  const platformClient = await makePlatformBitrixClient(
    app,
    domain.name,
    client,
  )
  if (platformClient) return platformClient

  const credential = await credentialRepo.get({ appId })
  if (!credential) throw new Error('Credential not found')

  const Client = clients[client as keyof typeof clients]
  if (!Client) {
    throw new Error('Client not found')
  }
  if (client === 'bitrix') {
    return new BitrixClient({
      bitrixCredential: credential,
      domain: domain?.name,
    })
  }
  return new Client(credential, domain?.name)
}

export async function makeBitrixClientByDomainAndAppCoode(
  domain: string,
  appCode: string,
  client: 'disk',
): Promise<BitrixDiskClient>
export async function makeBitrixClientByDomainAndAppCoode(
  domain: string,
  appCode: string,
  client: 'biconnector',
): Promise<BitrixBiConnectorClient>
export async function makeBitrixClientByDomainAndAppCoode(
  domain: string,
  appCode: string,
  client?: 'bitrix',
): Promise<BitrixClient>
export async function makeBitrixClientByDomainAndAppCoode(
  domain: string,
  appCode: string,
  client: ClientType = 'bitrix',
): Promise<BitrixClient | BitrixBiConnectorClient | BitrixDiskClient> {
  const domainEntity = await domainRepo.getDomain(domain)
  if (!domainEntity) throw new Error('Domain not found')

  const availableApp = await availableAppRepo.getById(appCode)
  if (!availableApp) throw new Error('Available app not found')

  const installedApp = await installedAppRepo.getByAppCodeAndDomainId(
    availableApp.id,
    domainEntity.id,
  )
  if (!installedApp) throw new Error('Installed app not found')

  const platformClient = await makePlatformBitrixClient(
    installedApp,
    domainEntity.name,
    client,
  )
  if (platformClient) return platformClient

  const credential = await credentialRepo.get({ appId: installedApp.id })
  if (!credential) throw new Error('Credential not found')

  if (client === 'bitrix') {
    return new BitrixClient({
      bitrixCredential: credential,
      domain: domainEntity.name,
    })
  }
  if (client === 'disk') {
    return new BitrixDiskClient(credential, domainEntity.name)
  }
  return new BitrixBiConnectorClient(credential, domainEntity.name)
}

const clients = {
  biconnector: BitrixBiConnectorClient,
  bitrix: BitrixClient,
  disk: BitrixDiskClient,
}

type ClientType = 'disk' | 'bitrix' | 'biconnector'
