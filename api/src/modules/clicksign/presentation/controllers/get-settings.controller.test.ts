import type { Request } from 'express'
import { describe, expect, it, vi } from 'vitest'
import type { GetInstalledAppRepository } from '@/shared/domain/repositories/instaled-app/get-installed-app.repository'
import type { ClickSignSettingsRepository } from '../../domain/repositories/clicksign-settings.repository'
import type { FreeDocumentQuota } from '../../application/free-document-quota'
import { GetSettingsController } from './get-settings.controller'

vi.mock('@/shared/infra/logger', () => ({
  apiLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

const USAGE = { used: 3, limit: 5, resetsAt: new Date('2026-12-01T03:00:00Z') }

function makeController(premium: boolean, usage: FreeDocumentQuota['usage']) {
  const apps = {
    getByAppCodeAndDomainId: vi
      .fn<GetInstalledAppRepository['getByAppCodeAndDomainId']>()
      .mockResolvedValue({
        id: 'app-1',
        appCodeId: 'crmthink.clicksign2',
      } as Awaited<
        ReturnType<GetInstalledAppRepository['getByAppCodeAndDomainId']>
      >),
  } as unknown as GetInstalledAppRepository
  const settings = {
    findByAppId: vi
      .fn<ClickSignSettingsRepository['findByAppId']>()
      .mockResolvedValue(null),
    upsertByAppId: vi.fn<ClickSignSettingsRepository['upsertByAppId']>(),
  }
  const quota = { usage: vi.fn(usage) }
  const controller = new GetSettingsController(
    apps,
    settings,
    () => Promise.resolve(premium),
    quota,
  )
  return { controller, quota }
}

const req = {
  appId: 'crmthink.clicksign2',
  domainId: 'dom-1',
} as unknown as Request

describe('GetSettingsController — contador do plano gratuito', () => {
  it('gratuito recebe o uso do mês', async () => {
    const { controller } = makeController(false, () => Promise.resolve(USAGE))
    const response = await controller.perform(req)
    expect(response.result).toMatchObject({ premium: false, usage: USAGE })
  })

  it('assinante não recebe contador nem consulta o uso', async () => {
    const { controller, quota } = makeController(true, () =>
      Promise.resolve(USAGE),
    )
    const response = await controller.perform(req)
    expect(response.result).toMatchObject({ premium: true, usage: null })
    expect(quota.usage).not.toHaveBeenCalled()
  })

  it('falha ao contar não derruba a tela', async () => {
    const { controller } = makeController(false, () =>
      Promise.reject(new Error('banco fora')),
    )
    const response = await controller.perform(req)
    expect(response.status).toBe(200)
    expect(response.result).toMatchObject({ premium: false, usage: null })
  })
})
