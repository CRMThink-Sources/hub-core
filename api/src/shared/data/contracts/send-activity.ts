/**
 * Atividade configurável do Bitrix (`crm.activity.configurable.*`): a entrada da
 * timeline que o usuário não edita nem apaga pela tela, ao contrário do comentário.
 * Só o app que a criou consegue alterá-la.
 */

/** Um bloco do corpo: `text`, `link` ou `lineOfBlocks`, com as propriedades dele. */
export type ActivityBlock = {
  type: string
  properties: Record<string, unknown>
}

export type ActivityLayout = {
  icon: { code: string }
  header: { title: string }
  body: {
    logo: { code: string }
    /** Chave só com letras, números, hífen e sublinhado: o Bitrix recusa o resto. */
    blocks: Record<string, ActivityBlock>
  }
}

export type SendActivityInput = {
  ownerTypeId: number
  ownerId: number
  /**
   * Quem executou a ação. Ausente, o Bitrix atribui ao dono do token (o usuário que
   * instalou o app), que é o que a atividade não deve mostrar.
   */
  responsibleId?: number
  layout: ActivityLayout
}

export type PublishedActivity = { activityId: string }

/**
 * O Bitrix respondeu com erro e, portanto, não gravou a atividade (campo inválido,
 * tipo de entidade que não aceita, código de ícone recusado). Diferente de falha
 * ambígua, repetir não duplica: quem chamou pode publicar de outra forma.
 */
export class ActivityRejectedError extends Error {
  constructor(readonly reason: string) {
    super(`O Bitrix recusou a atividade da timeline: ${reason}`)
    this.name = 'ActivityRejectedError'
  }
}

export interface ConfigurableActivityPublisher {
  /**
   * `null` = falha ambígua: o Bitrix pode ter gravado, então não publique de novo.
   * Lança `ActivityRejectedError` quando ele recusou, e o erro de pausa ou limite
   * quando nada foi gravado.
   */
  publish(input: SendActivityInput): Promise<PublishedActivity | null>
  /** `false` = a atividade não existe mais. Falha temporária lança. */
  update(
    input: Pick<SendActivityInput, 'responsibleId' | 'layout'> &
      PublishedActivity,
  ): Promise<boolean>
}
