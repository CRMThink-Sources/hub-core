/**
 * Emoji de reação do WhatsApp → código de reação do Bitrix24
 * (`imbot.v2.Chat.Message.Reaction.add`).
 *
 * O Bitrix aceita um conjunto **fixo** de códigos e o WhatsApp aceita qualquer emoji,
 * então a tradução é uma tabela, não uma regra. Emoji fora dela devolve `null` e o
 * chamador ignora a reação com log.
 *
 * **Só entram os códigos cujo nome na doc do Bitrix diz o emoji** (`redHeart`,
 * `clappingHands`…). Ficaram de fora `cry` ("Sad"), `laugh` ("Laughing"), `kiss`
 * ("Admiring"), `wonder` ("Shocked"), `angry` e `facepalm`: a doc não diz qual ícone
 * cada um mostra, e mapear pelo palpite troca o significado da reação, o que é pior
 * que não replicá-la. Entram numa segunda versão, depois de conferir o ícone na tela
 * do Bitrix (tarefa 7.4 da change `reacao-whatsapp-bitrix`).
 */
const WHATSAPP_EMOJI_TO_BITRIX_REACTION: ReadonlyMap<string, string> = new Map([
  ['👍', 'like'],
  ['👎', 'dislike'],
  ['😂', 'faceWithTearsOfJoy'],
  ['❤', 'redHeart'],
  ['😐', 'neutralFace'],
  ['🔥', 'fire'],
  ['🙂', 'slightlySmilingFace'],
  ['😉', 'winkingFace'],
  ['🙁', 'slightlyFrowningFace'],
  ['😭', 'loudlyCryingFace'],
  ['😛', 'faceWithStuckOutTongue'],
  ['😜', 'faceWithStuckOutTongueAndWinkingEye'],
  ['😎', 'smilingFaceWithSunglasses'],
  ['😕', 'confusedFace'],
  ['😳', 'flushedFace'],
  ['🤔', 'thinkingFace'],
  ['😈', 'smilingFaceWithHorns'],
  ['🤒', 'faceWithThermometer'],
  ['💩', 'poo'],
  ['💪', 'flexedBiceps'],
  ['👏', 'clappingHands'],
  ['✋', 'raisedHand'],
  ['😍', 'smilingFaceWithHeartEyes'],
  ['🥰', 'smilingFaceWithHearts'],
  ['🥺', 'pleadingFace'],
  ['😌', 'relievedFace'],
  ['🙏', 'foldedHands'],
  ['👌', 'okHand'],
  ['🤘', 'signHorns'],
  ['🤟', 'loveYouGesture'],
  ['🤡', 'clownFace'],
  ['🥳', 'partyingFace'],
  ['❓', 'questionMark'],
  ['❗', 'exclamationMark'],
  ['💡', 'lightBulb'],
  ['💣', 'bomb'],
  ['💤', 'sleepingSymbol'],
  ['❌', 'crossMark'],
  ['✅', 'whiteHeavyCheckMark'],
  ['👀', 'eyes'],
  ['🤝', 'handshake'],
  ['💯', 'hundredPoints'],
])

/**
 * Seletor de apresentação (U+FE0F, o que separa `❤` de `❤️`) e modificadores de tom de
 * pele (U+1F3FB–U+1F3FF). Não mudam o significado da reação, e o WhatsApp manda
 * `👍🏽` e `❤️` como variações do mesmo emoji — sem tirá-los, a tabela precisaria de
 * uma linha por variação.
 */
const IGNORED_EMOJI_MODIFIERS = /\uFE0F|[\u{1F3FB}-\u{1F3FF}]/gu

/**
 * Devolve o código do Bitrix para o emoji da reação, ou `null` quando não há
 * equivalente. Valor vazio também é `null`: é como a Z-API avisa que o contato
 * **removeu** a reação, e quem chama trata isso antes de pedir o mapeamento.
 */
export function mapWhatsappReactionToBitrix(emoji: string): string | null {
  const normalized = emoji.replace(IGNORED_EMOJI_MODIFIERS, '').trim()
  if (!normalized) return null

  return WHATSAPP_EMOJI_TO_BITRIX_REACTION.get(normalized) ?? null
}
