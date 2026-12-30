/** Começo do `LINE_NUMBER` das linhas que a api registra no Bitrix. */
export const LINE_PREFIX = 'THINKZAP-'

export type CallStatusKind =
  | 'dialing'
  | 'ongoing'
  | 'ended'
  | 'notAnswered'
  | 'noConnection'
  | 'micDenied'
  | 'lineDenied'
  | 'callFailed'
  | 'notReady'

/** Situação de uma efetuada, contada pela página de fundo à aba do cartão. */
export type CallStatus = { bitrixCallId: string; kind: CallStatusKind }

/** A aba perde o que passou antes de abrir, e por isso pergunta. */
export type StatusMessage =
  | { kind: 'status'; status: CallStatus }
  | { kind: 'status?' }

/** Nome do canal entre as abas e a aba do cartão. Um por portal. */
export const callsChannelName = (domain: string) => `thinkzap-calls:${domain}`
