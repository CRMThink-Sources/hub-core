import { useTranslation } from 'react-i18next'
import { Switch } from '@/components/ui/switch'
import { PremiumBadge } from '../../../premium/premium-ui'

type Props = {
  showCreateContact: boolean
  showCreateCompany: boolean
  createContact: boolean
  setCreateContact: (value: boolean) => void
  createCompany: boolean
  setCreateCompany: (value: boolean) => void
  locked?: boolean
}

export function OpcoesCriacaoSection({
  showCreateContact,
  showCreateCompany,
  createContact,
  setCreateContact,
  createCompany,
  setCreateCompany,
  locked = false,
}: Props) {
  const { t } = useTranslation('importsheet/configurar-importacao')
  const { t: tPremium } = useTranslation('importsheet/premium')
  if (!showCreateContact && !showCreateCompany) return null

  return (
    <div className="mt-4 flex flex-wrap items-center gap-6">
      <PremiumBadge />
      {showCreateContact && (
        <label className="flex cursor-pointer items-center gap-2">
          <Switch
            checked={createContact}
            onCheckedChange={setCreateContact}
            // Sem Premium só dá para desligar o que já estava ligado.
            disabled={locked && !createContact}
          />
          <span className="text-sm text-foreground">
            {t('opcoes.criarContato')}
          </span>
        </label>
      )}
      {showCreateCompany && (
        <label className="flex cursor-pointer items-center gap-2">
          <Switch
            checked={createCompany}
            onCheckedChange={setCreateCompany}
            disabled={locked && !createCompany}
          />
          <span className="text-sm text-foreground">
            {t('opcoes.criarEmpresa')}
          </span>
        </label>
      )}
      {locked && (
        <p className="w-full text-xs text-muted-foreground">
          {tPremium('vinculados')}
        </p>
      )}
    </div>
  )
}
