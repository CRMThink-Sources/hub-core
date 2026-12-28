import { axiosGenesys } from '@/infra/client/axios-genesys'
import { userTokenHeaders } from './widget-client'

export type WhatsappTemplate = {
  id: string
  name: string
  metaName: string
  language: string
  body: string
  variables: { id: string; description: string | null }[]
  buttons: string[]
}

export type WhatsappTemplates = {
  /** Falso sem credencial de servidor ou sem número remetente na configuração. */
  configured: boolean
  sender: string | null
  templates: WhatsappTemplate[]
}

export async function getWhatsappTemplates(): Promise<WhatsappTemplates> {
  return (await axiosGenesys().get(
    '/genesys/widget/whatsapp/templates',
  )) as unknown as WhatsappTemplates
}

export type SendWhatsappPayload = {
  idempotencyKey: string
  ownerTypeId: number
  ownerId: string
  phone: string
  responseId: string
  parameters: { id: string; value: string }[]
  campaign: string | null
}

export type SendWhatsappResult = {
  dispatchId: string
  messageId: string | null
  status: string
  activityId: string | null
}

export async function sendWhatsappTemplate(
  payload: SendWhatsappPayload,
): Promise<SendWhatsappResult> {
  return (await axiosGenesys().post(
    '/genesys/widget/whatsapp/messages',
    payload,
    { headers: await userTokenHeaders() },
  )) as unknown as SendWhatsappResult
}

/** Mesma regra da Meta que o backend aplica: falha aqui evita ida e volta. */
export function isValidParameterValue(value: string): boolean {
  return value.trim() !== '' && !/[\n\r\t]/.test(value) && !/ {5,}/.test(value)
}

export function renderTemplateBody(
  body: string,
  values: Record<string, string>,
): string {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, id: string) =>
    values[id]?.trim() ? values[id] : match,
  )
}
