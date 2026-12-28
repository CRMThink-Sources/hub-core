import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { saveOrgConfig } from './save-org-config'
import type {
  GenesysOrg,
  GenesysWhatsappIntegration,
} from '../infra/clients/genesys.client'
import type {
  GenesysOrgConfig,
  GenesysOrgConfigInput,
  GenesysOrgConfigRepository,
} from '../domain/repositories/genesys-org-config.repository'

const INPUT = {
  region: 'sae1.pure.cloud',
  pefAppName: null,
  clientId: 'client-1',
  clientSecret: 'secret-1',
}

function makeRepo(existing: GenesysOrgConfig | null = null) {
  const saved: GenesysOrgConfigInput[] = []

  const repo: GenesysOrgConfigRepository = {
    findByAppId: vi.fn().mockResolvedValue(existing),
    upsertByAppId: vi
      .fn()
      .mockImplementation((appId: string, input: GenesysOrgConfigInput) => {
        saved.push(input)
        return Promise.resolve({ appId, ...input })
      }),
  }

  return { repo, saved }
}

const org = { id: 'org-9', name: 'Acme Contact Center' }

describe('saveOrgConfig', () => {
  let fetchOrganization: Mock<() => Promise<GenesysOrg>>
  let listWhatsappIntegrations: Mock<
    () => Promise<GenesysWhatsappIntegration[]>
  >

  beforeEach(() => {
    fetchOrganization = vi.fn(() => Promise.resolve(org))
    listWhatsappIntegrations = vi.fn(() =>
      Promise.resolve([{ id: 'wa-1', name: 'Leonora Comercial' }]),
    )
  })

  it('valida contra o Genesys e grava a org devolvida', async () => {
    const { repo, saved } = makeRepo()

    await saveOrgConfig(
      {
        configs: repo,
        makeClient: () => ({ fetchOrganization, listWhatsappIntegrations }),
      },
      'app-1',
      INPUT,
    )

    expect(fetchOrganization).toHaveBeenCalled()
    expect(saved[0]).toMatchObject({
      clientId: 'client-1',
      region: 'sae1.pure.cloud',
      orgId: 'org-9',
      orgName: 'Acme Contact Center',
    })
    expect(saved[0]?.verifiedAt).toBeInstanceOf(Date)
  })

  // No PEF quem autentica é o agente pelo Genesys: não há o que validar aqui.
  it('grava sem chamar o Genesys quando não há credencial de servidor', async () => {
    const { repo, saved } = makeRepo()

    await saveOrgConfig(
      {
        configs: repo,
        makeClient: () => ({ fetchOrganization, listWhatsappIntegrations }),
      },
      'app-1',
      {
        region: 'sae1.pure.cloud',
        pefAppName: 'LeonoraCapitalCRMFink',
        clientId: null,
        clientSecret: null,
      },
    )

    expect(fetchOrganization).not.toHaveBeenCalled()
    expect(saved[0]).toMatchObject({
      pefAppName: 'LeonoraCapitalCRMFink',
      clientId: null,
      clientSecret: null,
      verifiedAt: null,
    })
  })

  // Gravar sem confirmar dá tela verde com nada funcionando.
  it('não grava nada quando o Genesys recusa a credencial', async () => {
    const { repo } = makeRepo()
    const upsert = vi.spyOn(repo, 'upsertByAppId')
    const recusa = new Error('invalid_client')

    await expect(
      saveOrgConfig(
        {
          configs: repo,
          makeClient: () => ({
            fetchOrganization: vi.fn(() => Promise.reject(recusa)),
            listWhatsappIntegrations,
          }),
        },
        'app-1',
        INPUT,
      ),
    ).rejects.toBe(recusa)

    expect(upsert).not.toHaveBeenCalled()
  })

  it('gera token de entrada na primeira gravação', async () => {
    const { repo, saved } = makeRepo()

    await saveOrgConfig(
      {
        configs: repo,
        makeClient: () => ({ fetchOrganization, listWhatsappIntegrations }),
      },
      'app-1',
      INPUT,
    )

    expect(saved[0]?.inboundToken).toMatch(/^[\w-]{20,}$/)
  })

  // O token está colado no Data Action do Genesys: rotacionar quebra sem aviso.
  it('preserva o token de entrada ao regravar a credencial', async () => {
    const { repo, saved } = makeRepo({
      appId: 'app-1',
      region: 'sae1.pure.cloud',
      pefAppName: null,
      clientId: 'antigo',
      clientSecret: 'antigo',
      orgId: 'org-9',
      orgName: 'Acme',
      inboundToken: 'token-que-o-genesys-ja-usa',
      verifiedAt: new Date('2026-01-01'),
      whatsappIntegrationId: 'wa-1',
      whatsappIntegrationName: 'Leonora Comercial',
    })

    await saveOrgConfig(
      {
        configs: repo,
        makeClient: () => ({ fetchOrganization, listWhatsappIntegrations }),
      },
      'app-1',
      INPUT,
    )

    expect(saved[0]?.inboundToken).toBe('token-que-o-genesys-ja-usa')
  })

  describe('credencial já gravada', () => {
    const stored: GenesysOrgConfig = {
      appId: 'app-1',
      region: 'sae1.pure.cloud',
      pefAppName: null,
      clientId: 'client-1',
      clientSecret: 'secret-1',
      orgId: 'org-9',
      orgName: 'Acme',
      inboundToken: 'tok',
      verifiedAt: new Date('2026-01-01'),
      whatsappIntegrationId: 'wa-1',
      whatsappIntegrationName: 'Leonora Comercial',
    }
    const deps = () => ({
      makeClient: () => ({ fetchOrganization, listWhatsappIntegrations }),
    })

    // Secret revogado não pode travar o resto da tela.
    it('salva telefonia sem chamar o Genesys', async () => {
      const { repo, saved } = makeRepo(stored)

      await saveOrgConfig({ configs: repo, ...deps() }, 'app-1', {
        region: 'sae1.pure.cloud',
        pefAppName: 'Pef',
      })

      expect(fetchOrganization).not.toHaveBeenCalled()
      expect(saved[0]).toMatchObject({
        pefAppName: 'Pef',
        clientId: 'client-1',
        clientSecret: 'secret-1',
        whatsappIntegrationId: 'wa-1',
      })
    })

    it('desliga o WhatsApp sem chamar o Genesys', async () => {
      const { repo, saved } = makeRepo(stored)

      await saveOrgConfig({ configs: repo, ...deps() }, 'app-1', {
        region: 'sae1.pure.cloud',
        pefAppName: null,
        whatsappIntegrationId: null,
      })

      expect(fetchOrganization).not.toHaveBeenCalled()
      expect(listWhatsappIntegrations).not.toHaveBeenCalled()
      expect(saved[0]?.whatsappIntegrationId).toBeNull()
    })

    it('secret vazio mantém o gravado', async () => {
      const { repo, saved } = makeRepo(stored)

      await saveOrgConfig({ configs: repo, ...deps() }, 'app-1', {
        region: 'sae1.pure.cloud',
        pefAppName: null,
        clientId: 'client-1',
        clientSecret: null,
      })

      expect(fetchOrganization).not.toHaveBeenCalled()
      expect(saved[0]?.clientSecret).toBe('secret-1')
    })

    it('client id vazio apaga a credencial e volta ao modo PEF', async () => {
      const { repo, saved } = makeRepo(stored)

      await saveOrgConfig({ configs: repo, ...deps() }, 'app-1', {
        region: 'sae1.pure.cloud',
        pefAppName: null,
        clientId: null,
        clientSecret: null,
      })

      expect(fetchOrganization).not.toHaveBeenCalled()
      expect(saved[0]).toMatchObject({
        clientId: null,
        clientSecret: null,
        orgId: null,
        orgName: null,
        verifiedAt: null,
        inboundToken: 'tok',
        whatsappIntegrationId: null,
      })
    })

    it('trocar a região revalida a credencial', async () => {
      const { repo } = makeRepo(stored)

      await saveOrgConfig({ configs: repo, ...deps() }, 'app-1', {
        region: 'mypurecloud.com',
        pefAppName: null,
      })

      expect(fetchOrganization).toHaveBeenCalled()
    })

    it('credencial de outra org desliga o número remetente', async () => {
      const { repo, saved } = makeRepo(stored)
      fetchOrganization.mockResolvedValue({ id: 'org-outra', name: 'Outra' })

      await saveOrgConfig({ configs: repo, ...deps() }, 'app-1', {
        region: 'sae1.pure.cloud',
        pefAppName: null,
        clientId: 'client-2',
        clientSecret: 'secret-2',
      })

      expect(saved[0]).toMatchObject({
        orgId: 'org-outra',
        whatsappIntegrationId: null,
        whatsappIntegrationName: null,
      })
    })
  })

  describe('número remetente do WhatsApp', () => {
    const deps = () => ({
      makeClient: () => ({ fetchOrganization, listWhatsappIntegrations }),
    })

    it('grava id e nome conferidos na org da credencial', async () => {
      const { repo, saved } = makeRepo()

      await saveOrgConfig({ configs: repo, ...deps() }, 'app-1', {
        ...INPUT,
        whatsappIntegrationId: 'wa-1',
      })

      expect(saved[0]).toMatchObject({
        whatsappIntegrationId: 'wa-1',
        whatsappIntegrationName: 'Leonora Comercial',
      })
    })

    it('recusa número que não é da org', async () => {
      const { repo } = makeRepo()

      await expect(
        saveOrgConfig({ configs: repo, ...deps() }, 'app-1', {
          ...INPUT,
          whatsappIntegrationId: 'de-outra-org',
        }),
      ).rejects.toMatchObject({
        errorCode: 'genesys.whatsapp.integration_not_found',
      })
    })

    it('exige credencial de servidor para escolher o número', async () => {
      const { repo } = makeRepo()

      await expect(
        saveOrgConfig({ configs: repo, ...deps() }, 'app-1', {
          region: 'sae1.pure.cloud',
          pefAppName: 'Pef',
          clientId: null,
          clientSecret: null,
          whatsappIntegrationId: 'wa-1',
        }),
      ).rejects.toMatchObject({ errorCode: 'genesys.whatsapp.not_configured' })
    })

    it('mantém o número gravado quando o campo não vem', async () => {
      const { repo, saved } = makeRepo({
        appId: 'app-1',
        region: 'sae1.pure.cloud',
        pefAppName: null,
        clientId: 'client-1',
        clientSecret: 'secret-1',
        orgId: 'org-9',
        orgName: 'Acme',
        inboundToken: 'tok',
        verifiedAt: null,
        whatsappIntegrationId: 'wa-1',
        whatsappIntegrationName: 'Leonora Comercial',
      })

      await saveOrgConfig({ configs: repo, ...deps() }, 'app-1', INPUT)

      expect(listWhatsappIntegrations).not.toHaveBeenCalled()
      expect(saved[0]?.whatsappIntegrationId).toBe('wa-1')
    })
  })
})
