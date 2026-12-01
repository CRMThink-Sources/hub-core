import { prisma } from '@/config/prisma.js'
import type { ClickSignDocumentRepository } from '@/modules/clicksign/domain/repositories/clicksign-document.repository'

export class PrismaClickSignDocumentRepository implements ClickSignDocumentRepository {
  async countSince(appId: string, since: Date): Promise<number> {
    return prisma.clickSignDocument.count({
      where: { appId, createdAt: { gte: since } },
    })
  }

  async reserve(input: {
    appId: string
    entity: string
    entityId: string
  }): Promise<string> {
    const row = await prisma.clickSignDocument.create({
      data: input,
      select: { id: true },
    })
    return row.id
  }

  async confirm(
    id: string,
    keys: { envelopeKey: string; documentKey: string },
  ): Promise<void> {
    await prisma.clickSignDocument.update({ where: { id }, data: keys })
  }

  async release(id: string): Promise<void> {
    await prisma.clickSignDocument.deleteMany({ where: { id } })
  }
}
