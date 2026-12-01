export interface ClickSignDocumentRepository {
  countSince(appId: string, since: Date): Promise<number>
  /** Grava o envio antes de acontecer, para entrar na contagem já na reserva. */
  reserve(input: {
    appId: string
    entity: string
    entityId: string
  }): Promise<string>
  confirm(
    id: string,
    keys: { envelopeKey: string; documentKey: string },
  ): Promise<void>
  release(id: string): Promise<void>
}
