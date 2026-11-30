import { describe, expect, it } from 'vitest'

import {
  parseCampaignBatchWindowMinutes,
  parseCrmthinkTasksGroupId,
  parseFailureRetentionDays,
  parseSendHistoryDays,
  parseManualSubscriptionGraceDays,
  parseStripeSyncEnabled,
  parseSubscriptionExpirationEnabled,
  positiveMs,
  resolveStripeEnvironment,
} from './env'

/**
 * O ambiente do gateway é lido do prefixo da chave, e não de `NODE_ENV`. Estes casos
 * ficam fixos porque o custo de errar é assimétrico: resolver `homolog` quando a
 * chave é live esconde o catálogo de produção (falha fechada, visível), e resolver
 * `production` quando a chave é de teste manda um price id que a conta não conhece
 * para o checkout de um cliente.
 */
describe('resolveStripeEnvironment', () => {
  it('resolve produção para a secret key live', () => {
    expect(resolveStripeEnvironment('sk_live_abc123')).toBe('production')
  })

  it('resolve produção para a restricted key live', () => {
    /**
     * `rk_` é aceita pelo gateway — só a publicável é recusada. Tratá-la como
     * homologação faria a produção ler o price id de teste.
     */
    expect(resolveStripeEnvironment('rk_live_abc123')).toBe('production')
  })

  it('resolve homologação para a chave de teste', () => {
    expect(resolveStripeEnvironment('sk_test_abc123')).toBe('homolog')
    expect(resolveStripeEnvironment('rk_test_abc123')).toBe('homolog')
  })

  it('resolve homologação para chave ausente ou vazia', () => {
    expect(resolveStripeEnvironment('')).toBe('homolog')
    expect(resolveStripeEnvironment(undefined)).toBe('homolog')
  })

  it('resolve homologação para valor malformado', () => {
    /**
     * Inclui o caso da publicável no lugar da secret: o gateway recusa isso no
     * construtor, e até lá o ambiente fechado é o default certo.
     */
    expect(resolveStripeEnvironment('pk_live_abc123')).toBe('homolog')
    expect(resolveStripeEnvironment('sk_live')).toBe('homolog')
    expect(resolveStripeEnvironment('live_sk_abc')).toBe('homolog')
    expect(resolveStripeEnvironment('  sk_live_abc123')).toBe('homolog')
  })
})

describe('parseSubscriptionExpirationEnabled', () => {
  it('segue os efeitos de provider quando ausente', () => {
    expect(parseSubscriptionExpirationEnabled(undefined, true)).toBe(true)
    expect(parseSubscriptionExpirationEnabled(undefined, false)).toBe(false)
  })

  it('só os literais explícitos sobrescrevem', () => {
    expect(parseSubscriptionExpirationEnabled('true', false)).toBe(true)
    expect(parseSubscriptionExpirationEnabled('false', true)).toBe(false)
    expect(parseSubscriptionExpirationEnabled('', false)).toBe(false)
    expect(parseSubscriptionExpirationEnabled('yes', false)).toBe(false)
  })
})

describe('parseManualSubscriptionGraceDays', () => {
  it('ausente ou vazio é 0', () => {
    expect(parseManualSubscriptionGraceDays(undefined)).toBe(0)
    expect(parseManualSubscriptionGraceDays('')).toBe(0)
  })

  it('aceita inteiros não negativos', () => {
    expect(parseManualSubscriptionGraceDays('0')).toBe(0)
    expect(parseManualSubscriptionGraceDays('3')).toBe(3)
  })

  it('inválido vira 0', () => {
    expect(parseManualSubscriptionGraceDays('-1')).toBe(0)
    expect(parseManualSubscriptionGraceDays('abc')).toBe(0)
    expect(parseManualSubscriptionGraceDays('1.5')).toBe(0)
  })
})

describe('parseStripeSyncEnabled', () => {
  it('true e false explícitos valem sempre', () => {
    expect(parseStripeSyncEnabled('true', false, 'homolog')).toBe(true)
    expect(parseStripeSyncEnabled('false', true, 'production')).toBe(false)
  })

  it('ausente: liga só com provider ligado e chave live', () => {
    expect(parseStripeSyncEnabled(undefined, true, 'production')).toBe(true)
    expect(parseStripeSyncEnabled(undefined, true, 'homolog')).toBe(false)
    expect(parseStripeSyncEnabled(undefined, false, 'production')).toBe(false)
  })
})

describe('parseCrmthinkTasksGroupId', () => {
  it('ausente ou vazio é o grupo 2677', () => {
    expect(parseCrmthinkTasksGroupId(undefined)).toBe(2677)
    expect(parseCrmthinkTasksGroupId('')).toBe(2677)
  })

  it('aceita id inteiro positivo', () => {
    expect(parseCrmthinkTasksGroupId('42')).toBe(42)
  })

  it('inválido vira 2677', () => {
    expect(parseCrmthinkTasksGroupId('0')).toBe(2677)
    expect(parseCrmthinkTasksGroupId('abc')).toBe(2677)
    expect(parseCrmthinkTasksGroupId('1.5')).toBe(2677)
  })
})

describe('parseFailureRetentionDays', () => {
  it('usa 7 dias quando ausente ou vazio', () => {
    expect(parseFailureRetentionDays(undefined)).toBe(7)
    expect(parseFailureRetentionDays('')).toBe(7)
    expect(parseFailureRetentionDays('  ')).toBe(7)
  })

  it('aceita um inteiro maior ou igual a 1', () => {
    expect(parseFailureRetentionDays('1')).toBe(1)
    expect(parseFailureRetentionDays('15')).toBe(15)
  })

  /** Expurgo apaga dado: valor ruim recusa o boot em vez de virar "apague tudo". */
  it.each(['0', '-3', '2.5', 'sete', 'NaN', '1e1', '0x10'])(
    'recusa o valor inválido %s dizendo qual variável corrigir',
    raw => {
      expect(() => parseFailureRetentionDays(raw)).toThrow(
        /FAILURE_RETENTION_DAYS/,
      )
    },
  )
})

describe('positiveMs', () => {
  it('lê um valor válido', () => {
    expect(positiveMs('1500', 99)).toBe(1500)
  })

  it.each([undefined, '', 'abc', '0', '-5', 'NaN', 'Infinity'])(
    'cai no padrão com %j',
    raw => {
      expect(positiveMs(raw, 99)).toBe(99)
    },
  )
})

describe('parseSendHistoryDays', () => {
  it('vazio usa o padrão de 90 dias', () => {
    expect(parseSendHistoryDays(undefined)).toBe(90)
    expect(parseSendHistoryDays('')).toBe(90)
    expect(parseSendHistoryDays('  ')).toBe(90)
  })

  it('aceita inteiro maior ou igual a 1', () => {
    expect(parseSendHistoryDays('1')).toBe(1)
    expect(parseSendHistoryDays('120')).toBe(120)
  })

  it.each(['0', '-3', '1.5', 'abc'])('recusa "%s" nomeando a variável', raw => {
    expect(() => parseSendHistoryDays(raw)).toThrow(
      /THINKZAP_SEND_HISTORY_DAYS/,
    )
  })
})

describe('parseCampaignBatchWindowMinutes', () => {
  it('vazio usa o padrão de 30 minutos', () => {
    expect(parseCampaignBatchWindowMinutes(undefined)).toBe(30)
    expect(parseCampaignBatchWindowMinutes('')).toBe(30)
    expect(parseCampaignBatchWindowMinutes('  ')).toBe(30)
  })

  it('aceita inteiro maior ou igual a 1', () => {
    expect(parseCampaignBatchWindowMinutes('1')).toBe(1)
    expect(parseCampaignBatchWindowMinutes('90')).toBe(90)
  })

  it.each(['0', '-3', '1.5', 'abc'])('recusa "%s" nomeando a variável', raw => {
    expect(() => parseCampaignBatchWindowMinutes(raw)).toThrow(
      /THINKZAP_CAMPAIGN_BATCH_WINDOW_MINUTES/,
    )
  })
})
