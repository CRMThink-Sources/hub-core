import { prisma } from '@/config/prisma.js'
import type {
  WhatsappDispatch,
  WhatsappDispatchInput,
  WhatsappDispatchPatch,
  WhatsappDispatchRepository,
  WhatsappReply,
} from '@/modules/genesys/domain/repositories/whatsapp-dispatch.repository'

type Row = Omit<WhatsappDispatch, 'attributes' | 'replies'> & {
  attributes: unknown
  replies: unknown
}

/** P2002 = unique violado: outra requisição com a mesma chave gravou antes. */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === 'P2002'
  )
}

function toDomain(row: Row): WhatsappDispatch {
  const raw = row.attributes
  const attributes =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, string>)
      : {}

  const replies = Array.isArray(row.replies)
    ? (row.replies as WhatsappReply[])
    : []

  return { ...row, attributes, replies }
}

export class PrismaWhatsappDispatchRepository implements WhatsappDispatchRepository {
  async findById(id: string): Promise<WhatsappDispatch | null> {
    const row = await prisma.genesysWhatsappDispatch.findUnique({
      where: { id },
    })
    return row ? toDomain(row) : null
  }

  async releaseFailedKey(dispatch: WhatsappDispatch): Promise<void> {
    await prisma.genesysWhatsappDispatch.updateMany({
      where: {
        id: dispatch.id,
        idempotencyKey: dispatch.idempotencyKey,
        status: 'send_failed',
      },
      data: {
        idempotencyKey: `${dispatch.idempotencyKey}:failed:${dispatch.id}`,
      },
    })
  }

  async hasNewerInConversation(dispatch: WhatsappDispatch): Promise<boolean> {
    if (!dispatch.conversationId) return false

    const newer = await prisma.genesysWhatsappDispatch.findFirst({
      where: {
        appId: dispatch.appId,
        conversationId: dispatch.conversationId,
        createdAt: { gt: dispatch.createdAt },
        messageId: { not: null },
      },
      select: { id: true },
    })
    return newer !== null
  }

  async findNextInConversation(
    dispatch: WhatsappDispatch,
  ): Promise<WhatsappDispatch | null> {
    if (!dispatch.conversationId) return null

    const row = await prisma.genesysWhatsappDispatch.findFirst({
      where: {
        appId: dispatch.appId,
        conversationId: dispatch.conversationId,
        createdAt: { gt: dispatch.createdAt },
        messageId: { not: null },
      },
      orderBy: { createdAt: 'asc' },
    })
    return row ? toDomain(row) : null
  }

  async findByIdempotencyKey(
    appId: string,
    idempotencyKey: string,
  ): Promise<WhatsappDispatch | null> {
    const row = await prisma.genesysWhatsappDispatch.findUnique({
      where: { appId_idempotencyKey: { appId, idempotencyKey } },
    })
    return row ? toDomain(row) : null
  }

  async create(
    appId: string,
    input: WhatsappDispatchInput,
  ): Promise<WhatsappDispatch | null> {
    try {
      const row = await prisma.genesysWhatsappDispatch.create({
        data: { appId, ...input, status: 'pending' },
      })
      return toDomain(row)
    } catch (error) {
      if (isUniqueViolation(error)) return null
      throw error
    }
  }

  async update(
    id: string,
    patch: WhatsappDispatchPatch,
  ): Promise<WhatsappDispatch> {
    const row = await prisma.genesysWhatsappDispatch.update({
      where: { id },
      data: patch,
    })
    return toDomain(row)
  }
}
