import type {
  CallAgent,
  CallAgentAccess,
} from '@/modules/thinkzap/application/calls/call-agent-access'
import type {
  CallRepository,
  ThinkzapCallRecord,
} from '@/modules/thinkzap/domain/repositories/call.repository'
import {
  callPhoneVariants,
  externalLineNumber,
} from '@/modules/thinkzap/domain/value-objects/call-phone'
import { thinkzapError } from '@/modules/thinkzap/errors/catalog'
import { apiLogger } from '@/shared/infra/logger'

export type CallCrmEntity = {
  type: 'CONTACT' | 'COMPANY' | 'LEAD'
  id: number
}

/** 200 atendida, 304 não atendida, 603 recusada pelo atendente. */
export type CallStatusCode = 200 | 304 | 603

export interface TelephonyGateway {
  /** Procura na ordem recebida; a primeira forma com resultado vence. */
  findCrmEntity(phones: string[]): Promise<CallCrmEntity | null>
  /** Registra a recebida, abre o cartão e devolve o `CALL_ID`. */
  register(input: {
    userId: string
    phone: string
    lineNumber: string
    entity: CallCrmEntity | null
  }): Promise<string>
  show(bitrixCallId: string, userId: string): Promise<void>
  hide(bitrixCallId: string, userIds: string[]): Promise<void>
  finish(input: {
    bitrixCallId: string
    userId: string
    duration: number
    statusCode: CallStatusCode
  }): Promise<void>
}

type CallEvent = {
  subscriptionItemId: string
  zapiCallId: string
  phone: string
}

/**
 * Traduz o que o navegador viu em efeitos na telefonia. Os eventos chegam em dobro
 * e de várias abas, então cada efeito único é reivindicado no banco antes.
 */
export class CallTelephony {
  constructor(
    private readonly access: Pick<CallAgentAccess, 'assertLine'>,
    private readonly calls: CallRepository,
    private readonly telephony: TelephonyGateway,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async incoming(agent: CallAgent, event: CallEvent) {
    const line = await this.access.assertLine(agent, event.subscriptionItemId)
    const phones = callPhoneVariants(event.phone)
    const { call, created } = await this.calls.claimInbound({
      appId: agent.appId,
      subscriptionItemId: line.subscriptionItemId,
      zapiInstanceId: line.instanceId,
      zapiCallId: event.zapiCallId,
      phone: phones[0]!,
    })

    if (!created) {
      const ringing = !call.activeAt && !call.endedAt
      if (call.bitrixCallId && ringing) {
        const bitrixCallId = call.bitrixCallId
        await this.send(() =>
          this.telephony.show(bitrixCallId, agent.bitrixUserId),
        )
      }
      // Sem `bitrixCallId` o primeiro registro ainda não voltou: a página repete.
      return { callId: call.id, bitrixCallId: call.bitrixCallId }
    }

    const entity = await this.findEntity(agent, phones)
    let bitrixCallId: string
    try {
      bitrixCallId = await this.send(() =>
        this.telephony.register({
          userId: agent.bitrixUserId,
          phone: phones[0]!,
          lineNumber: externalLineNumber(line.subscriptionItemId),
          entity,
        }),
      )
    } catch (error) {
      // Sem isto a linha ficaria presa: a repetição veria a chamada já aberta.
      await this.calls.discard(call.id)
      throw error
    }
    await this.calls.attachBitrixCallId(call.id, bitrixCallId)

    return { callId: call.id, bitrixCallId }
  }

  /** O `CALL_ID` da efetuada já vem registrado pelo clique no CRM. */
  async outgoing(
    agent: CallAgent,
    // Sem `zapiCallId` quando a discagem nem começou: a chamada ainda precisa
    // de um id nosso para ser finalizada.
    event: Omit<CallEvent, 'zapiCallId'> & {
      bitrixCallId: string
      zapiCallId?: string
    },
  ) {
    const line = await this.access.assertLine(agent, event.subscriptionItemId)
    const { call } = await this.calls.claimOutbound({
      appId: agent.appId,
      subscriptionItemId: line.subscriptionItemId,
      zapiInstanceId: line.instanceId,
      bitrixCallId: event.bitrixCallId,
      bitrixUserId: agent.bitrixUserId,
      phone: callPhoneVariants(event.phone)[0]!,
    })
    // O `CALL_ID` vem do navegador: pode apontar para a chamada de outro portal.
    if (call.appId !== agent.appId) {
      throw thinkzapError('thinkzap.call.line_denied')
    }
    if (event.zapiCallId) {
      await this.calls.attachZapiCallId(call.id, event.zapiCallId)
    }

    return { callId: call.id, bitrixCallId: event.bitrixCallId }
  }

  async active(agent: CallAgent, callId: string): Promise<void> {
    await this.owned(agent, callId)
    await this.calls.markActive(callId, agent.bitrixUserId, this.now())

    const { call, agentUserIds } = await this.owned(agent, callId)
    if (call.direction !== 'INBOUND') return
    if (call.bitrixUserId !== agent.bitrixUserId || !call.bitrixCallId) return

    const others = agentUserIds.filter(id => id !== agent.bitrixUserId)
    if (others.length === 0) return

    const bitrixCallId = call.bitrixCallId
    await this.send(() => this.telephony.hide(bitrixCallId, others))
  }

  /** `finished: false` = o registro ainda não voltou; a página repete. */
  async end(
    agent: CallAgent,
    callId: string,
    { refused, dismissed }: { refused: boolean; dismissed?: boolean },
  ): Promise<{ finished: boolean }> {
    const { call, agentUserIds } = await this.owned(agent, callId)
    // A aba de quem não atendeu também vê eventos; só quem falou encerra.
    if (call.activeAt && call.bitrixUserId !== agent.bitrixUserId) {
      return { finished: true }
    }

    // "Ignorar" só dispensa quem clicou; os outros atendentes ainda podem atender.
    if (dismissed && !call.activeAt && agentUserIds.length > 1) {
      return { finished: true }
    }

    const endedAt = this.now()
    if (!(await this.calls.claimFinish(call.id, endedAt))) {
      return { finished: true }
    }
    if (!call.bitrixCallId) {
      await this.calls.releaseFinish(call.id)
      return { finished: false }
    }

    const bitrixCallId = call.bitrixCallId
    try {
      await this.send(() =>
        this.telephony.finish({
          bitrixCallId,
          userId: call.bitrixUserId ?? agent.bitrixUserId,
          duration: call.activeAt
            ? Math.round((endedAt.getTime() - call.activeAt.getTime()) / 1000)
            : 0,
          statusCode: call.activeAt ? 200 : refused ? 603 : 304,
        }),
      )
    } catch (error) {
      await this.calls.releaseFinish(call.id)
      throw error
    }

    return { finished: true }
  }

  private async owned(
    agent: CallAgent,
    callId: string,
  ): Promise<{ call: ThinkzapCallRecord; agentUserIds: string[] }> {
    const call = await this.calls.findById(callId)
    if (!call || call.appId !== agent.appId) {
      throw thinkzapError('thinkzap.call.line_denied')
    }
    const line = await this.access.assertLine(agent, call.subscriptionItemId)
    return { call, agentUserIds: line.agentUserIds }
  }

  private async findEntity(
    agent: CallAgent,
    phones: string[],
  ): Promise<CallCrmEntity | null> {
    try {
      return await this.telephony.findCrmEntity(phones)
    } catch (error) {
      // Chamada sem vínculo ainda vale mais do que chamada sem registro.
      apiLogger.warn(
        { app: 'thinkzap', domain: agent.domain, reason: reasonOf(error) },
        'Contato de uma ligação não pôde ser buscado no CRM',
      )
      return null
    }
  }

  private async send<T>(effect: () => Promise<T>): Promise<T> {
    try {
      return await effect()
    } catch (error) {
      // Só a mensagem: o erro do axios carrega o access token na requisição.
      throw thinkzapError(
        'thinkzap.call.telephony_failed',
        new Error(reasonOf(error)),
      )
    }
  }
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
