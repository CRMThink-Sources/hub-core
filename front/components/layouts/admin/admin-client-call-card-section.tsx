'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { axiosPortal } from '@/infra/client/axios-portal'
import { resolveDeploymentApiError } from './admin-deployment.helpers'

type ActionResult = {
  result: 'registered' | 'disabled' | 'deleted' | 'not_found'
}

const RESULT_KEYS = {
  registered: 'callCardResultRegistered',
  disabled: 'callCardResultDisabled',
  deleted: 'callCardResultDeleted',
  not_found: 'callCardResultNotFound',
}

type Props = {
  appId: string
}

/** Instala as ligações com a aba do cartão, ou tira só a aba. */
export function AdminClientCallCardSection({ appId }: Props) {
  const { t } = useTranslation('admin/app-settings')
  const [running, setRunning] = useState<'post' | 'delete' | null>(null)
  const [feedback, setFeedback] = useState<{
    ok: boolean
    message: string
  } | null>(null)

  async function run(method: 'post' | 'delete') {
    setRunning(method)
    setFeedback(null)
    try {
      const { result } = await axiosPortal()[method]<ActionResult>(
        `/portal/apps/${appId}/call-card-tab`,
      )
      setFeedback({
        ok: result !== 'disabled',
        message: t(RESULT_KEYS[result]),
      })
    } catch (err) {
      setFeedback({
        ok: false,
        message: resolveDeploymentApiError(err, t, 'callCard'),
      })
    } finally {
      setRunning(null)
    }
  }

  return (
    <div className="admin-card p-6">
      <h3 className="text-base font-medium text-foreground">
        {t('callCardTitle')}
      </h3>
      <p className="mt-2 text-sm text-muted-foreground">
        {t('callCardDescription')}
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <Button
          onClick={() => {
            void run('post')
          }}
          disabled={running !== null}
        >
          {running === 'post' ? (
            <Loader2 className="size-4 animate-spin" />
          ) : null}
          {t('callCardRegister')}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            void run('delete')
          }}
          disabled={running !== null}
        >
          {running === 'delete' ? (
            <Loader2 className="size-4 animate-spin" />
          ) : null}
          {t('callCardDelete')}
        </Button>
      </div>

      {feedback ? (
        <p
          className={
            feedback.ok
              ? 'mt-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950 dark:text-green-300'
              : 'mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300'
          }
        >
          {feedback.message}
        </p>
      ) : null}
    </div>
  )
}
