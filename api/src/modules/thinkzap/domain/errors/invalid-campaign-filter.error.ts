/**
 * Um filtro da aba Campanhas veio com valor que a consulta não sabe aplicar.
 *
 * Como na aba Envios, só o que não tem leitura razoável vira erro (estado desconhecido,
 * data inválida): período longo demais e página fora da faixa são ajustados. O
 * controller responde 400. Erro próprio porque a campanha não tem o estado `PARTIAL`
 * (uma row por destinatário, sem partes) e a mensagem não deve oferecê-lo.
 */
export class InvalidCampaignFilterError extends Error {
  constructor(
    readonly field: 'status' | 'from' | 'to',
    readonly value: string,
  ) {
    super(
      field === 'status'
        ? `Status "${value}" não é aceito na lista de destinatários da campanha. Use WAITING, SENT, DELIVERED, READ, FAILED ou UNKNOWN.`
        : `Data "${value}" inválida no filtro "${field}" da lista de campanhas. Envie a data em formato ISO 8601.`,
    )
    this.name = 'InvalidCampaignFilterError'
  }
}
