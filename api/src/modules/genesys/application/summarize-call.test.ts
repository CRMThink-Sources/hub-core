import { describe, expect, it } from 'vitest'
import type {
  GenesysConversation,
  GenesysConversationDetails,
} from '../infra/clients/genesys.client'
import { summarizeCall } from './summarize-call'

// Recortes das conversas reais 870c859a (atendida) e e7f5b53d (não atendida).
const answeredConversation: GenesysConversation = {
  id: '870c859a-9e1b-4039-83a9-6a63aaf937d4',
  recordingState: 'NONE',
  participants: [
    {
      purpose: 'user',
      name: 'usuario teste',
      wrapupRequired: false,
      calls: [{ recording: false }],
    },
    { purpose: 'external', name: 'Mobile Number, Brazil' },
  ],
}

const answeredDetails: GenesysConversationDetails = {
  mediaStatsMinConversationMos: 4.40772971523728,
  participants: [
    {
      purpose: 'user',
      sessions: [
        {
          mediaType: 'voice',
          metrics: [
            { name: 'tContacting', value: 476 },
            { name: 'tDialing', value: 19090 },
            { name: 'tHandle', value: 33981 },
            { name: 'tTalk', value: 14415 },
            { name: 'tTalkComplete', value: 14415 },
          ],
          segments: [
            {
              segmentType: 'contacting',
              segmentEnd: '2026-10-22T14:42:39.993Z',
            },
            { segmentType: 'dialing', segmentEnd: '2026-10-22T14:42:59.083Z' },
            {
              segmentType: 'interact',
              disconnectType: 'peer',
              segmentEnd: '2026-10-22T14:43:13.498Z',
            },
          ],
        },
      ],
    },
    {
      purpose: 'external',
      sessions: [
        {
          segments: [
            {
              segmentType: 'interact',
              disconnectType: 'endpoint',
              segmentEnd: '2026-10-22T14:43:13.497Z',
            },
          ],
        },
      ],
    },
  ],
}

const missedDetails: GenesysConversationDetails = {
  mediaStatsMinConversationMos: 4.8954804238942,
  participants: [
    {
      purpose: 'user',
      sessions: [
        {
          mediaType: 'voice',
          metrics: [
            { name: 'tDialing', value: 8522 },
            { name: 'tHandle', value: 9002 },
          ],
          segments: [
            {
              segmentType: 'dialing',
              disconnectType: 'client',
              segmentEnd: '2026-10-22T14:42:37.901Z',
            },
          ],
        },
      ],
    },
  ],
}

describe('summarizeCall', () => {
  it('resume a ligação atendida com os tempos e quem desligou', () => {
    const { ready, summary } = summarizeCall(
      answeredConversation,
      answeredDetails,
    )

    expect(ready).toBe(true)
    expect(summary).toEqual({
      agentName: 'usuario teste',
      queueName: null,
      dialingMs: 19090,
      talkMs: 14415,
      handleMs: 33981,
      endedBy: 'customer',
      mos: 4.40772971523728,
      recorded: false,
      wrapup: null,
    })
  })

  it('atribui ao agente a ligação cancelada enquanto chamava', () => {
    const { summary } = summarizeCall(answeredConversation, missedDetails)

    expect(summary.endedBy).toBe('agent')
    expect(summary.talkMs).toBeNull()
  })

  it('não está pronto sem o analytics', () => {
    expect(summarizeCall(answeredConversation, null).ready).toBe(false)
  })

  it('espera a tabulação quando ela é obrigatória', () => {
    const pending: GenesysConversation = {
      ...answeredConversation,
      participants: [{ purpose: 'agent', name: 'a', wrapupRequired: true }],
    }

    expect(summarizeCall(pending, answeredDetails).ready).toBe(false)
  })

  it('marca gravada quando o recordingmetadata lista arquivo', () => {
    const { ready, summary } = summarizeCall(
      answeredConversation,
      answeredDetails,
      [{ id: 'rec-1' }],
    )

    expect(ready).toBe(true)
    expect(summary.recorded).toBe(true)
  })

  it('espera o arquivo quando a conversa diz que gravou e a lista ainda está vazia', () => {
    const recording: GenesysConversation = {
      ...answeredConversation,
      recordingState: 'ACTIVE',
    }

    expect(summarizeCall(recording, answeredDetails, []).ready).toBe(false)
    expect(summarizeCall(recording, answeredDetails, null).ready).toBe(true)
  })

  it('lê fila e tabulação de ligação via ACD', () => {
    const viaQueue: GenesysConversation = {
      id: 'x',
      participants: [
        { purpose: 'acd', name: 'Cobrança' },
        {
          purpose: 'agent',
          name: 'Ana',
          wrapupRequired: true,
          wrapup: { code: 'c1', name: 'Acordo fechado', notes: 'Paga dia 5' },
        },
      ],
    }

    const { ready, summary } = summarizeCall(viaQueue, answeredDetails)

    expect(ready).toBe(true)
    expect(summary.queueName).toBe('Cobrança')
    expect(summary.wrapup).toEqual({
      name: 'Acordo fechado',
      notes: 'Paga dia 5',
    })
  })
})
