import { describe, expect, it } from 'vitest'
import { mapWhatsappReactionToBitrix } from './map-whatsapp-reaction-to-bitrix'

describe('mapWhatsappReactionToBitrix', () => {
  it.each([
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
  ])('traduz %s para %s', (emoji, code) => {
    expect(mapWhatsappReactionToBitrix(emoji)).toBe(code)
  })

  it('ignora o seletor de apresentação: ❤️ é o mesmo que ❤', () => {
    expect(mapWhatsappReactionToBitrix('❤️')).toBe('redHeart')
  })

  it.each([['👍🏻'], ['👍🏼'], ['👍🏽'], ['👍🏾'], ['👍🏿']])(
    'ignora o tom de pele: %s é o mesmo que 👍',
    emoji => {
      expect(mapWhatsappReactionToBitrix(emoji)).toBe('like')
    },
  )

  it('ignora tom de pele e seletor juntos', () => {
    expect(mapWhatsappReactionToBitrix('✋\u{1F3FD}️')).toBe('raisedHand')
  })

  it('devolve null para emoji sem equivalente no Bitrix', () => {
    expect(mapWhatsappReactionToBitrix('🦄')).toBeNull()
  })

  it('devolve null para reação vazia (o contato removeu a reação)', () => {
    expect(mapWhatsappReactionToBitrix('')).toBeNull()
    expect(mapWhatsappReactionToBitrix('  ')).toBeNull()
  })

  it('devolve null para texto que não é emoji', () => {
    expect(mapWhatsappReactionToBitrix('like')).toBeNull()
  })

  /**
   * Os seis códigos que a doc descreve sem dizer o ícone ficam de fora de propósito:
   * o teste trava a decisão para ninguém os mapear por palpite.
   */
  it('não mapeia, por palpite, os códigos de ícone incerto', () => {
    for (const emoji of ['😢', '😆', '😘', '😮', '😠', '🤦']) {
      expect(mapWhatsappReactionToBitrix(emoji)).toBeNull()
    }
  })
})
