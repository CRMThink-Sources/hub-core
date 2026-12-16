import { prisma } from '@/config/prisma.js'
import type {
  IdentityEntry,
  IdentityIndexRepository,
  IdentitySource,
  IdentitySourceInput,
  IdentitySourceRepository,
} from '@/modules/genesys/domain/repositories/identity.repository'

export class PrismaIdentitySourceRepository implements IdentitySourceRepository {
  async listByAppId(appId: string): Promise<IdentitySource[]> {
    return prisma.genesysIdentitySource.findMany({
      where: { appId },
      select: {
        id: true,
        kind: true,
        presetId: true,
        fieldCode: true,
        entityTypeId: true,
      },
    })
  }

  /** Substitui tudo numa transação; o índice da fonte removida sai na reindexação que o salvar enfileira. */
  async replaceAll(
    appId: string,
    sources: IdentitySourceInput[],
  ): Promise<IdentitySource[]> {
    await prisma.$transaction([
      prisma.genesysIdentitySource.deleteMany({ where: { appId } }),
      prisma.genesysIdentitySource.createMany({
        data: sources.map(source => ({ appId, ...source })),
      }),
    ])

    return this.listByAppId(appId)
  }
}

export class PrismaIdentityIndexRepository implements IdentityIndexRepository {
  /**
   * `createMany` com `skipDuplicates` não atualiza nome nem origem de quem já
   * existe, então a reindexação nunca corrigiria um cadastro renomeado.
   */
  async upsertMany(
    appId: string,
    entries: IdentityEntry[],
    seenAt: Date,
  ): Promise<number> {
    let written = 0

    for (const entry of entries) {
      await prisma.genesysIdentityIndex.upsert({
        where: {
          appId_docNormalized_entityTypeId_entityId: {
            appId,
            docNormalized: entry.docNormalized,
            entityTypeId: entry.entityTypeId,
            entityId: entry.entityId,
          },
        },
        create: { appId, ...entry, updatedAt: seenAt },
        update: {
          displayName: entry.displayName,
          docType: entry.docType,
          source: entry.source,
          updatedAt: seenAt,
        },
      })
      written += 1
    }

    return written
  }

  async deleteNotSeenSince(appId: string, seenAt: Date): Promise<number> {
    const { count } = await prisma.genesysIdentityIndex.deleteMany({
      where: { appId, updatedAt: { lt: seenAt } },
    })
    return count
  }

  async findByDocument(
    appId: string,
    docNormalized: string,
  ): Promise<IdentityEntry[]> {
    return prisma.genesysIdentityIndex.findMany({
      where: { appId, docNormalized },
      select: {
        docNormalized: true,
        docType: true,
        entityTypeId: true,
        entityId: true,
        displayName: true,
        source: true,
      },
    })
  }

  async findByEntity(
    appId: string,
    entityTypeId: number,
    entityId: string,
  ): Promise<IdentityEntry[]> {
    return prisma.genesysIdentityIndex.findMany({
      where: { appId, entityTypeId, entityId },
      select: {
        docNormalized: true,
        docType: true,
        entityTypeId: true,
        entityId: true,
        displayName: true,
        source: true,
      },
    })
  }

  async countByAppId(appId: string): Promise<number> {
    return prisma.genesysIdentityIndex.count({ where: { appId } })
  }
}
