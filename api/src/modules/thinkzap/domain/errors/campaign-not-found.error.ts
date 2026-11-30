/**
 * A campanha pedida não pode ser mostrada a quem pediu.
 *
 * Uma única classe para todas as negações (id inexistente, de outra instalação, vencida
 * pela retenção), porque qualquer diferença na resposta revelaria que a campanha existe.
 * O controller responde 404.
 */
export class CampaignNotFoundError extends Error {
  constructor() {
    super(
      'Campanha não encontrada. Confira o id ou volte à lista de campanhas: só aparecem as campanhas dentro do prazo de guarda do histórico.',
    )
    this.name = 'CampaignNotFoundError'
  }
}
