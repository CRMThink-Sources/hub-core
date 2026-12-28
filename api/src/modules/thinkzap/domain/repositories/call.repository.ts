export type CallDirection = 'INBOUND' | 'OUTBOUND'

export type ThinkzapCallRecord = {
  id: string
  appId: string
  subscriptionItemId: string
  zapiInstanceId: string
  zapiCallId: string | null
  bitrixCallId: string | null
  bitrixUserId: string | null
  direction: CallDirection
  phone: string
  activeAt: Date | null
  endedAt: Date | null
  finishedAt: Date | null
  createdAt: Date
}

type NewCall = {
  appId: string
  subscriptionItemId: string
  zapiInstanceId: string
  phone: string
}

export type NewInboundCall = NewCall & { zapiCallId: string }
export type NewOutboundCall = NewCall & {
  bitrixCallId: string
  bitrixUserId: string
}

/** `created: false` = outra aba ou um evento repetido já abriu a chamada. */
export type ClaimedCall = { call: ThinkzapCallRecord; created: boolean }

export interface CallRepository {
  claimInbound(input: NewInboundCall): Promise<ClaimedCall>
  claimOutbound(input: NewOutboundCall): Promise<ClaimedCall>
  findById(id: string): Promise<ThinkzapCallRecord | null>
  findByZapiCallId(
    zapiInstanceId: string,
    zapiCallId: string,
  ): Promise<ThinkzapCallRecord | null>
  /** Desfaz a abertura quando a telefonia não registrou a chamada. */
  discard(id: string): Promise<void>
  attachBitrixCallId(id: string, bitrixCallId: string): Promise<void>
  attachZapiCallId(id: string, zapiCallId: string): Promise<void>
  /** Só o primeiro atendimento vale: é ele que define quem falou e desde quando. */
  markActive(id: string, bitrixUserId: string, at: Date): Promise<void>
  /** `true` só para quem deve enviar o encerramento à telefonia. */
  claimFinish(id: string, endedAt: Date): Promise<boolean>
  /** Devolve a chamada à fila quando o envio do encerramento falha. */
  releaseFinish(id: string): Promise<void>
  findUnfinishedCreatedBefore(date: Date): Promise<ThinkzapCallRecord[]>
}
