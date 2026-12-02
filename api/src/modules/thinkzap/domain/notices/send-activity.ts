import type {
  ActivityBlock,
  ActivityLayout,
} from '@/shared/data/contracts/send-activity'
import type { RecipientState } from '../send-notice'
import {
  commentTitle,
  DETAILED_RECIPIENTS_LIMIT,
  isSentGroup,
  sendStatusCopy,
  stateText,
  stateTotals,
  type SendCommentInput,
} from './send-comment'
import { fileFieldPairs, timelineLabels } from './timeline-notices'

/**
 * A atividade de timeline de um disparo, em blocos. Par de `renderSendComment`: mesmo
 * conteúdo, mas sem BBCode, porque a atividade configurável mostra o texto como veio.
 * Função pura, remontada inteira a cada mudança de status, como o comentário.
 */

/** Códigos registrados no portal pelo app; os de sistema entram quando o registro falha. */
export const THINKZAP_ICON_CODE = 'thinkzap_icon'
export const THINKZAP_LOGO_CODE = 'thinkzap_logo'

/**
 * Teto de blocos de destinatário: o Bitrix limita os elementos de uma estrutura
 * (`TOO_MANY_ITEMS`) e não documenta o número, então a lista longa é cortada aqui, e o
 * resumo por estado continua dizendo o total.
 */
const MAX_RECIPIENT_BLOCKS = 30

const text = (value: string): ActivityBlock => ({
  type: 'text',
  properties: { value },
})

const bold = (value: string): ActivityBlock => ({
  type: 'text',
  properties: { value, bold: true },
})

/** "Rótulo: valor" em uma linha, com o rótulo em negrito. */
const field = (label: string, value: string): ActivityBlock => ({
  type: 'lineOfBlocks',
  properties: { blocks: { label: bold(`${label}:`), value: text(value) } },
})

/** Linhas do rodapé de status, na mesma ordem do comentário. */
function statusBlocks(input: SendCommentInput): [string, ActivityBlock][] {
  const { status, unknownAction } = sendStatusCopy(input.locale)
  const [only, ...others] = input.recipients

  if (only && others.length === 0) {
    const value = stateText(input, only)
    return [
      [
        'status',
        field(
          status,
          only.hasUnconfirmed
            ? `${value.replace(/\.+$/, '')}. ${unknownAction}`
            : value,
        ),
      ],
    ]
  }

  const summarized = input.recipients.length > DETAILED_RECIPIENTS_LIMIT
  const detailed = (
    summarized
      ? input.recipients.filter(
          ({ state }: { state: RecipientState }) =>
            state !== 'WAITING' && !isSentGroup(state),
        )
      : input.recipients
  ).slice(0, MAX_RECIPIENT_BLOCKS)
  const omitted =
    (summarized
      ? input.recipients.filter(
          ({ state }) => state !== 'WAITING' && !isSentGroup(state),
        ).length
      : input.recipients.length) - detailed.length

  return [
    ['statusTitle', bold(`${status}:`)],
    ...(summarized
      ? stateTotals(input).map((line, i): [string, ActivityBlock] => [
          `total${i}`,
          text(line),
        ])
      : []),
    ...detailed.map((recipient, i): [string, ActivityBlock] => [
      `recipient${i}`,
      text(`${recipient.destination} — ${stateText(input, recipient)}`),
    ]),
    ...(omitted > 0
      ? [['omitted', text(`+${omitted}`)] as [string, ActivityBlock]]
      : []),
    ...(input.recipients.some(r => r.hasUnconfirmed)
      ? [['unknownAction', text(unknownAction)] as [string, ActivityBlock]]
      : []),
  ]
}

export function renderSendActivityLayout(
  input: SendCommentInput,
): ActivityLayout {
  const labels = timelineLabels(input.locale)
  const [first] = input.recipients
  const to =
    first && input.recipients.length === 1
      ? first.destination
      : String(input.recipients.length)

  const blocks: [string, ActivityBlock][] = [
    // Valor vazio o Bitrix recusa: sem número da linha, a linha some em vez de ir em branco.
    ...(input.fromPhone
      ? [
          ['from', field(labels.from, input.fromPhone)] as [
            string,
            ActivityBlock,
          ],
        ]
      : []),
    ['to', field(labels.to, to)],
    ...(input.template
      ? [
          [
            'template',
            field(
              labels.template,
              `${input.template.name} (${input.template.language})`,
            ),
          ] as [string, ActivityBlock],
        ]
      : []),
    // Linha própria: a do `Template:` serve à conciliação da cobrança e não muda.
    ...(input.template?.templateId
      ? [
          [
            'templateId',
            field(labels.templateId, input.template.templateId),
          ] as [string, ActivityBlock],
        ]
      : []),
    ...(input.text.trim()
      ? [
          ['messageTitle', bold(`${labels.message}:`)] as [
            string,
            ActivityBlock,
          ],
          ['message', text(input.text)] as [string, ActivityBlock],
        ]
      : []),
    ...(input.files
      ? fileFieldPairs(labels, input.files).map(
          ({ label, value }, i): [string, ActivityBlock] => [
            `file${i}`,
            field(label, value),
          ],
        )
      : []),
    ...statusBlocks(input),
  ]

  return {
    icon: { code: THINKZAP_ICON_CODE },
    header: { title: commentTitle(input) },
    body: {
      logo: { code: THINKZAP_LOGO_CODE },
      blocks: Object.fromEntries(blocks),
    },
  }
}
