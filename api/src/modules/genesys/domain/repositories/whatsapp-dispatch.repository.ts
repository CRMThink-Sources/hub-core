/** Mensagem que o cliente mandou na conversa depois do disparo. */
export type WhatsappReply = { id: string; text: string; at: string }

export type WhatsappDispatch = {
  id: string
  appId: string
  idempotencyKey: string
  messageId: string | null
  conversationId: string | null
  responseId: string
  templateName: string
  toAddress: string
  body: string
  ownerTypeId: number
  ownerId: string
  bitrixUserId: string | null
  activityId: string | null
  status: string
  errorMessage: string | null
  attributesSavedAt: Date | null
  /** Gravados no Genesys junto com o envio; o job reenvia se o PATCH falhar. */
  attributes: Record<string, string>
  replies: WhatsappReply[]
  createdAt: Date
}

export type WhatsappDispatchInput = Pick<
  WhatsappDispatch,
  | 'idempotencyKey'
  | 'responseId'
  | 'templateName'
  | 'toAddress'
  | 'body'
  | 'ownerTypeId'
  | 'ownerId'
  | 'bitrixUserId'
  | 'attributes'
>

export type WhatsappDispatchPatch = Partial<
  Pick<
    WhatsappDispatch,
    | 'messageId'
    | 'conversationId'
    | 'activityId'
    | 'status'
    | 'errorMessage'
    | 'attributesSavedAt'
    | 'replies'
  >
>

export interface WhatsappDispatchRepository {
  findById(id: string): Promise<WhatsappDispatch | null>
  findByIdempotencyKey(
    appId: string,
    idempotencyKey: string,
  ): Promise<WhatsappDispatch | null>
  /** `null` quando outra requisição com a mesma chave chegou primeiro. */
  create(
    appId: string,
    input: WhatsappDispatchInput,
  ): Promise<WhatsappDispatch | null>
  update(id: string, patch: WhatsappDispatchPatch): Promise<WhatsappDispatch>
  /**
   * Tira a chave de um envio recusado pelo Genesys para a nova tentativa usar a
   * mesma chave. Só mexe se ainda estiver `send_failed`: duas tentativas ao mesmo
   * tempo não liberam duas vezes.
   */
  releaseFailedKey(dispatch: WhatsappDispatch): Promise<void>
  /** Outro disparo aceito depois deste, na mesma conversa do Genesys. */
  hasNewerInConversation(dispatch: WhatsappDispatch): Promise<boolean>
  /** Primeiro disparo aceito depois deste na mesma conversa: as respostas passam a ser dele. */
  findNextInConversation(
    dispatch: WhatsappDispatch,
  ): Promise<WhatsappDispatch | null>
}
