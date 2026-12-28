import { randomUUID } from 'node:crypto'
import { prisma } from '@/config/prisma.js'
import type {
  CallRepository,
  ClaimedCall,
  NewInboundCall,
  NewOutboundCall,
  ThinkzapCallRecord,
} from '@/modules/thinkzap/domain/repositories/call.repository'

/** P2002 é "unique constraint failed". */
function isDuplicate(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'P2002'
}

/**
 * A idempotência é do banco, não de uma leitura antes da escrita: duas abas chegam
 * juntas e ambas não encontrariam nada.
 */
export class PrismaCallRepository implements CallRepository {
  async claimInbound(input: NewInboundCall): Promise<ClaimedCall> {
    try {
      const call = await prisma.thinkzapCall.create({
        data: { id: randomUUID(), direction: 'INBOUND', ...input },
      })
      return { call, created: true }
    } catch (error) {
      if (!isDuplicate(error)) throw error
      return this.existing(error, {
        zapiInstanceId: input.zapiInstanceId,
        zapiCallId: input.zapiCallId,
      })
    }
  }

  async claimOutbound(input: NewOutboundCall): Promise<ClaimedCall> {
    try {
      const call = await prisma.thinkzapCall.create({
        data: { id: randomUUID(), direction: 'OUTBOUND', ...input },
      })
      return { call, created: true }
    } catch (error) {
      if (!isDuplicate(error)) throw error
      return this.existing(error, { bitrixCallId: input.bitrixCallId })
    }
  }

  async findById(id: string): Promise<ThinkzapCallRecord | null> {
    return prisma.thinkzapCall.findUnique({ where: { id } })
  }

  async findByZapiCallId(
    zapiInstanceId: string,
    zapiCallId: string,
  ): Promise<ThinkzapCallRecord | null> {
    return prisma.thinkzapCall.findFirst({
      where: { zapiInstanceId, zapiCallId },
    })
  }

  async discard(id: string): Promise<void> {
    await prisma.thinkzapCall.deleteMany({ where: { id, bitrixCallId: null } })
  }

  async attachBitrixCallId(id: string, bitrixCallId: string): Promise<void> {
    await prisma.thinkzapCall.update({
      where: { id },
      data: { bitrixCallId },
    })
  }

  async attachZapiCallId(id: string, zapiCallId: string): Promise<void> {
    await prisma.thinkzapCall.updateMany({
      where: { id, zapiCallId: null },
      data: { zapiCallId },
    })
  }

  async markActive(id: string, bitrixUserId: string, at: Date): Promise<void> {
    await prisma.thinkzapCall.updateMany({
      where: { id, activeAt: null },
      data: { activeAt: at, bitrixUserId },
    })
  }

  async claimFinish(id: string, endedAt: Date): Promise<boolean> {
    const { count } = await prisma.thinkzapCall.updateMany({
      where: { id, finishedAt: null },
      data: { endedAt, finishedAt: new Date() },
    })
    return count === 1
  }

  async releaseFinish(id: string): Promise<void> {
    await prisma.thinkzapCall.updateMany({
      where: { id },
      data: { finishedAt: null },
    })
  }

  async findUnfinishedCreatedBefore(date: Date): Promise<ThinkzapCallRecord[]> {
    return prisma.thinkzapCall.findMany({
      where: { finishedAt: null, createdAt: { lt: date } },
    })
  }

  private async existing(
    error: unknown,
    where:
      | { zapiInstanceId: string; zapiCallId: string }
      | { bitrixCallId: string },
  ): Promise<ClaimedCall> {
    const call = await prisma.thinkzapCall.findFirst({ where })
    if (!call) throw error
    return { call, created: false }
  }
}
