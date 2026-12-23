'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  formatBitrixUserName,
  getBitrixUsersByIds,
  searchBitrixUsers,
  type BitrixUserSearchHit,
} from '@/bitrix/user-search'
import { ConfigCard } from './config-card'

const SEARCH_DELAY_MS = 300

type Props = {
  ids: string[]
  onChange: (ids: string[]) => void
  disabled: boolean
}

export function LigacoesAtendentes({ ids, onChange, disabled }: Props) {
  const { t } = useTranslation('thinkzap/configuracoes/ligacoes')
  const [busca, setBusca] = useState('')
  const [achados, setAchados] = useState<BitrixUserSearchHit[]>([])
  const [conhecidos, setConhecidos] = useState<
    Record<string, BitrixUserSearchHit>
  >({})

  const semNome = ids.filter(id => !conhecidos[id]).join(',')

  const lembrar = (users: BitrixUserSearchHit[]) =>
    setConhecidos(prev => ({
      ...prev,
      ...Object.fromEntries(users.map(u => [String(u.ID), u])),
    }))

  useEffect(() => {
    if (!semNome) return
    // Falha só deixa o "Usuário #id" no lugar do nome.
    void getBitrixUsersByIds(semNome.split(','))
      .then(lembrar)
      .catch(() => undefined)
  }, [semNome])

  useEffect(() => {
    const termo = busca.trim()
    if (termo.length < 2) return
    let vivo = true
    const timer = setTimeout(() => {
      void searchBitrixUsers(termo)
        .then(users => vivo && setAchados(users))
        .catch(() => vivo && setAchados([]))
    }, SEARCH_DELAY_MS)
    return () => {
      vivo = false
      clearTimeout(timer)
    }
  }, [busca])

  const candidatos =
    busca.trim().length < 2
      ? []
      : achados.filter(u => !ids.includes(String(u.ID))).slice(0, 6)

  function adicionar(user: BitrixUserSearchHit) {
    lembrar([user])
    onChange([...ids, String(user.ID)])
    setBusca('')
  }

  return (
    <ConfigCard title={t('atendentes')} description={t('atendentesHint')}>
      <div className="flex flex-col gap-3">
        <Input
          aria-label={t('buscar')}
          placeholder={t('buscar')}
          value={busca}
          disabled={disabled}
          onChange={e => setBusca(e.target.value)}
          className="max-w-sm"
        />

        {candidatos.length > 0 && (
          <ul className="max-w-sm rounded-lg border border-border">
            {candidatos.map(user => (
              <li key={user.ID}>
                <button
                  type="button"
                  onClick={() => adicionar(user)}
                  className="w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-accent"
                >
                  {formatBitrixUserName(user)}
                </button>
              </li>
            ))}
          </ul>
        )}

        {ids.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('semAtendentes')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {ids.map(id => {
              const user = conhecidos[id] ?? { ID: id }
              const nome = formatBitrixUserName(user)

              return (
                <li key={id} className="flex items-center gap-3 py-3">
                  <div className="mr-auto min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {nome}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      {user.WORK_POSITION}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    aria-label={t('removerNome', { nome })}
                    onClick={() => onChange(ids.filter(i => i !== id))}
                  >
                    {t('remover')}
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </ConfigCard>
  )
}
