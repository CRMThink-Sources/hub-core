'use client'

import { useEffect, useState } from 'react'
import {
  apiErrorMessage,
  getOrgConfig,
  getSetupStatus,
  type OrgConfig,
  type SetupStatus,
} from '../_lib/genesys-client'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { GeneralForm } from './_components/general-form'
import { InboundTokenPanel } from './_components/inbound-token-panel'
import { TelephonyForm } from './_components/telephony-form'
import { WhatsappSenderForm } from './_components/whatsapp-sender-form'

type Loaded = { setup: SetupStatus; config: OrgConfig }

type State =
  | { status: 'loading' }
  | ({ status: 'ready' } & Loaded)
  | { status: 'error'; message: string }

export default function ConfiguracoesPage() {
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const [setup, config] = await Promise.all([
          getSetupStatus(),
          getOrgConfig(),
        ])
        if (!cancelled) setState({ status: 'ready', setup, config })
      } catch (e) {
        if (!cancelled) {
          setState({
            status: 'error',
            message: apiErrorMessage(e, 'Falha ao carregar o estado do app.'),
          })
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [])

  /** Salvar muda o checklist junto — evita uma segunda ida ao servidor. */
  function handleSaved(config: OrgConfig) {
    setState(current =>
      current.status === 'ready'
        ? {
            ...current,
            config,
            setup: {
              ...current.setup,
              genesysConfigured: config.configured,
              region: config.region,
            },
          }
        : current,
    )
  }

  return (
    <div className="p-8">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold text-slate-900">
          Conector Genesys
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Toda interação do Genesys vira registro no card do Bitrix24.
        </p>
      </header>

      {state.status === 'loading' && (
        <p className="text-sm text-slate-500">Carregando...</p>
      )}

      {state.status === 'error' && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-800">
          <p className="text-sm">{state.message}</p>
        </div>
      )}

      {state.status === 'ready' && (
        <div className="space-y-8">
          <SetupChecklist setup={state.setup} config={state.config} />

          <Tabs defaultValue="geral">
            <TabsList>
              <TabsTrigger value="geral">Geral</TabsTrigger>
              <TabsTrigger value="telefonia">Telefonia</TabsTrigger>
              <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
            </TabsList>

            <TabsContent value="geral" className="pt-4">
              <GeneralForm config={state.config} onSaved={handleSaved} />
            </TabsContent>

            <TabsContent value="telefonia" className="space-y-6 pt-4">
              <TelephonyForm config={state.config} onSaved={handleSaved} />
              {state.config.serverCredentials && state.config.inboundToken && (
                <InboundTokenPanel token={state.config.inboundToken} />
              )}
            </TabsContent>

            <TabsContent value="whatsapp" className="pt-4">
              {state.config.serverCredentials ? (
                <WhatsappSenderForm
                  config={state.config}
                  onSaved={handleSaved}
                />
              ) : (
                <p className="max-w-2xl rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                  O envio de WhatsApp sai do servidor do CRMThink e precisa da
                  credencial de servidor. Preencha client id e secret na aba
                  Geral para escolher o número remetente.
                </p>
              )}
            </TabsContent>
          </Tabs>
        </div>
      )}
    </div>
  )
}

/** Separadas porque falham separado — um status só não diria qual cobrar. */
function SetupChecklist({
  setup,
  config,
}: {
  setup: SetupStatus
  config: OrgConfig
}) {
  return (
    <div className="grid max-w-4xl gap-4 sm:grid-cols-2">
      <StepCard
        done={setup.placementBound}
        title="Bitrix24"
        detail={bitrixDetail(setup)}
      />
      <StepCard
        done={config.serverCredentials && config.verifiedAt !== null}
        title="Conexão Genesys"
        detail={connectionDetail(config)}
      />
      <StepCard
        done={setup.genesysConfigured}
        title="Telefonia"
        detail={telephonyDetail(setup, config)}
      />
      <StepCard
        done={config.whatsappIntegrationId !== null}
        title="WhatsApp"
        detail={whatsappDetail(config)}
      />
    </div>
  )
}

/** Nomeia o placement que faltou: "incompleto" manda reinstalar no escuro. */
function bitrixDetail(setup: SetupStatus): string {
  if (setup.placementBound) {
    return 'Aba de interações registrada nos cards e tipo de atividade criado. Feito na instalação do app.'
  }

  const faltas: string[] = []

  if (setup.missingPlacements.length > 0) {
    faltas.push(`abas não registradas: ${setup.missingPlacements.join(', ')}`)
  }
  if (!setup.activityTypeRegistered) {
    faltas.push('tipo de atividade não criado')
  }

  return `Registro incompleto neste portal — ${faltas.join('; ')}. Reinstalar o app refaz o registro.`
}

function connectionDetail(config: OrgConfig): string {
  if (!config.serverCredentials) {
    return `Região ${config.region}, sem credencial de servidor: gravação, detalhes das ligações e WhatsApp ficam desligados.`
  }
  return `Região ${config.region}. Conectado a ${config.orgName ?? config.orgId ?? 'org confirmada'}.`
}

function telephonyDetail(setup: SetupStatus, config: OrgConfig): string {
  if (!setup.genesysConfigured) {
    return `Região ainda não confirmada. Sugerida: ${config.region}.`
  }
  return config.pefAppName
    ? `Softphone ligado à integração ${config.pefAppName}.`
    : 'Softphone com a integração padrão do Genesys.'
}

function whatsappDetail(config: OrgConfig): string {
  if (config.whatsappIntegrationName) {
    return `Templates enviados pelo número ${config.whatsappIntegrationName}.`
  }
  return config.serverCredentials
    ? 'Desligado: escolha o número remetente na aba WhatsApp.'
    : 'Desligado: precisa da credencial de servidor na aba Geral.'
}

function StepCard({
  done,
  title,
  detail,
}: {
  done: boolean
  title: string
  detail: string
}) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <div className="flex items-center gap-2">
        <span
          className={`inline-block h-2.5 w-2.5 rounded-full ${
            done ? 'bg-emerald-500' : 'bg-slate-300'
          }`}
        />
        <h2 className="font-medium text-slate-900">{title}</h2>
        <span className="text-xs text-slate-500">
          {done ? 'configurado' : 'pendente'}
        </span>
      </div>
      <p className="mt-2 text-sm text-slate-600">{detail}</p>
    </div>
  )
}
