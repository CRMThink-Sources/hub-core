// Espelho de `api/src/modules/thinkzap/domain/bot-flow/flow.ts`. Duplicado porque são
// pacotes separados; o `botFlowGraphSchema` do servidor recusa o que divergir.

export type NodeId = string

/** Espelha `MAX_QUESTION_OPTIONS` do servidor: acima disso o `PATCH` recusa. */
export const MAX_QUESTION_OPTIONS = 20

/** Espelha `MAX_FLOWS_POR_APP` do servidor: acima disso o `POST` recusa. */
export const MAX_FLOWS_PER_APP = 5

/** Nome que o usuário dá ao bloco. Só organização — o cliente nunca vê. */
export type NodeName = string

/** Onde o bloco fica no canvas. Ausente = layout calculado. */
export type NodePosition = { x: number; y: number }

/** De que lado cada saída sai, por id de porta. Ausente = pela direita. */
export type PortSides = Record<string, 'right' | 'bottom'>

export type QuestionOption = {
  label: string
  value: string
  /**
   * Outras respostas que levam a esta opção ("ajuda" para "Suporte").
   *
   * O rótulo é o que o cliente lê na mensagem, então não serve para ensinar o bot: mudar
   * "Suporte" para "Suporte/ajuda" mudaria o texto exibido. Ver `matchOption` na API.
   */
  aliases?: string[]
  next: NodeId
}

export type VarOperator = 'eq' | 'neq' | 'contains' | 'empty' | 'notEmpty'

export type VarTest = {
  var: string
  op: VarOperator
  value?: string
}

/** Num só lugar: com tabelas separadas, o cartão e o painel diriam coisas diferentes. */
export const VAR_OPERATOR_LABEL: Record<VarOperator, string> = {
  notEmpty: 'tem',
  empty: 'vazia',
  eq: '=',
  neq: '≠',
  contains: 'contém',
}

/** Ordem em que o editor oferece os operadores. */
export const VAR_OPERATORS: VarOperator[] = [
  'notEmpty',
  'empty',
  'eq',
  'neq',
  'contains',
]

/**
 * Condição em uma linha. Antes o cartão contava os ramos sem dizer o que testam.
 *
 * Os rótulos entram por parâmetro porque a tela é traduzida: o padrão em português
 * serve a quem chama sem `i18n` (testes, uso fora de componente).
 */
export function describeVarTest(
  test: VarTest,
  labels?: { operadores?: Record<VarOperator, string>; variavel?: string },
): string {
  const nome = test.var.trim() || labels?.variavel || 'variável'
  const operador = (labels?.operadores ?? VAR_OPERATOR_LABEL)[test.op]

  if (test.op === 'empty' || test.op === 'notEmpty') {
    return `${nome} ${operador}`
  }

  return `${nome} ${operador} ${test.value?.trim() || '?'}`
}

export type HandoffTarget =
  /** Canal Aberto — o mesmo canal em que a conversa já está. */
  | { type: 'queue' }
  /** Canal Aberto — outro canal do portal. */
  | { type: 'line'; lineId: string }
  /** Uniformemente: rodízio entre os selecionados, um por conversa. */
  | { type: 'evenly'; bitrixUserIds: string[] }
  /** Para Todos: cai na fila do canal, que avisa os selecionados conforme a config dele. */
  | { type: 'all'; bitrixUserIds: string[] }

export type HandoffTargetType = HandoffTarget['type']

/** Espelha os literais do `handoffTargetSchema` do servidor. Não é a ordem do seletor. */
export const HANDOFF_TARGET_TYPES: HandoffTargetType[] = [
  'queue',
  'line',
  'evenly',
  'all',
]

/**
 * Como a conversa é distribuída na entrega. `queue` e `line` são a mesma opção do seletor
 * ("Canal Aberto"), separadas só por qual canal recebe.
 */
export type HandoffDistribution = 'channel' | 'evenly' | 'all'

/** Rótulos do seletor de distribuição, na ordem em que o painel os oferece. */
export const HANDOFF_DISTRIBUTION_LABEL: Record<HandoffDistribution, string> = {
  channel: 'Canal Aberto',
  evenly: 'Uniformemente',
  all: 'Para Todos',
}

/** Uma linha por opção: o rótulo sozinho não diz quem acaba recebendo a conversa. */
export const HANDOFF_DISTRIBUTION_HINT: Record<HandoffDistribution, string> = {
  channel: 'canal destino',
  evenly: 'rodízio entre os atendentes selecionados',
  all: 'todos os selecionados são avisados pela fila do canal',
}

export const HANDOFF_DISTRIBUTIONS: HandoffDistribution[] = [
  'channel',
  'evenly',
  'all',
]

/** Qual opção do seletor representa o alvo. */
export function targetDistribution(target: HandoffTarget): HandoffDistribution {
  if (target.type === 'evenly') return 'evenly'
  if (target.type === 'all') return 'all'
  return 'channel'
}

/** Atendentes do alvo. Vazio em `Canal Aberto`, que não tem lista. */
export function targetUserIds(target: HandoffTarget): string[] {
  return target.type === 'evenly' || target.type === 'all'
    ? target.bitrixUserIds
    : []
}

/**
 * Troca de opção mantendo o que a nova entende: a lista sobrevive entre `evenly` e `all`,
 * mas não vira `bitrixUserIds` num alvo de canal, que o zod do servidor recusa no `PATCH`.
 */
export function withDistribution(
  distribution: HandoffDistribution,
  anterior: HandoffTarget | null,
): HandoffTarget {
  if (distribution === 'channel') {
    return anterior?.type === 'line' ? anterior : { type: 'queue' }
  }

  return {
    type: distribution,
    bitrixUserIds: targetUserIds(anterior ?? { type: 'queue' }),
  }
}

export type MessageNode = {
  id: NodeId
  kind: 'message'
  position?: NodePosition
  portSides?: PortSides
  name?: NodeName
  text: string
  /** Nome sem prefixo. Presente = o bloco espera a resposta e guarda em `capture.<nome>`. */
  capture?: string
  next: NodeId
}

export type QuestionNode = {
  id: NodeId
  kind: 'question'
  position?: NodePosition
  portSides?: PortSides
  name?: NodeName
  text: string
  options: QuestionOption[]
  capture?: string
  retryText?: string
  maxAttempts: number
  onExhausted: NodeId
}

export type ConditionNode = {
  id: NodeId
  kind: 'condition'
  position?: NodePosition
  portSides?: PortSides
  name?: NodeName
  branches: Array<{ when: VarTest; next: NodeId }>
  otherwise: NodeId
  /**
   * Receita que criou o bloco (`ja-e-cliente`, …). Só o editor lê: uma receita pergunta
   * uma coisa e tem duas respostas, então lá o painel não oferece mais condições. O motor
   * ignora — o bloco continua sendo um `condition` comum.
   */
  recipeId?: string
}

/** Desvia pelo expediente do canal aberto. Os dois caminhos são obrigatórios. */
export type ScheduleNode = {
  id: NodeId
  kind: 'schedule'
  position?: NodePosition
  portSides?: PortSides
  name?: NodeName
  whenOpen: NodeId
  whenClosed: NodeId
}

export type HandoffNode = {
  id: NodeId
  kind: 'handoff'
  position?: NodePosition
  portSides?: PortSides
  name?: NodeName
  text?: string
  target: HandoffTarget
}

export type FinishNode = {
  id: NodeId
  kind: 'finish'
  position?: NodePosition
  portSides?: PortSides
  name?: NodeName
  text?: string
}

export type FlowNode =
  | MessageNode
  | QuestionNode
  | ConditionNode
  | ScheduleNode
  | HandoffNode
  | FinishNode

export type FlowNodeKind = FlowNode['kind']

export type FlowSettings = {
  escapeKeywords: string[]
  /** Para quem a conversa vai quando a palavra aparece. `null` desliga a saída. */
  escapeTarget: HandoffTarget | null
  /** Última fala antes de transferir. Ausente = transferência calada. */
  escapeText?: string
  /**
   * Sussurra ao operador, no handoff, o resumo do que o bot apurou.
   *
   * Ausente vale como ligado: fluxo salvo antes deste campo sempre sussurrou.
   */
  whisperSummary?: boolean
}

export type BotFlowGraph = {
  entryNodeId: NodeId
  nodes: FlowNode[]
  settings: FlowSettings
}

/** Espelha `shouldWhisperSummary` do servidor: ausente vale como ligado. */
export const shouldWhisperSummary = (settings: FlowSettings): boolean =>
  settings.whisperSummary !== false

export type BotFlowStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'

export type BotFlow = {
  id: string
  appId: string
  name: string
  status: BotFlowStatus
  version: number
  graph: BotFlowGraph
  publishedAt: string | null
  createdAt: string
  updatedAt: string
}

export type BotFlowSummary = Omit<BotFlow, 'graph'> & { nodeCount: number }

export type FlowIssueCode =
  | 'malformed'
  | 'duplicate-node-id'
  | 'entry-not-found'
  | 'target-not-found'
  | 'unreachable-node'
  | 'loop-without-wait'
  | 'no-terminal-reachable'
  | 'escape-target-incomplete'
  | 'duplicate-option-value'
  | 'option-label-missing'
  | 'self-target'
  | 'handoff-target-incomplete'
  | 'condition-var-invalid'
  | 'node-text-missing'
  | 'unknown-var'
  | 'schedule-path-missing'

export type FlowIssue = {
  code: FlowIssueCode
  nodeId?: NodeId
  detail?: string
}

export type BotFlowBinding = {
  id: string
  appId: string
  flowId: string
  flowName: string
  flowStatus: BotFlowStatus
  lineId: string
  priority: number
  active: boolean
  condition: unknown | null
  createdAt: string
  updatedAt: string
}

export type BotEffect =
  | { kind: 'say'; text: string }
  /** Vai ao chat sem chegar ao cliente: contexto para quem assume o atendimento. */
  | { kind: 'whisper'; text: string }
  | { kind: 'handoff'; target: HandoffTarget }
  | { kind: 'finish' }
  | { kind: 'abort'; reason: 'loop' | 'unknown-node' }

export type SimulationState = {
  currentNodeId: NodeId
  vars: Record<string, string>
  attempts: number
}

/** Rótulos por tipo de nó, compartilhados entre o `select` e o card. */
export const NODE_KIND_LABEL: Record<FlowNodeKind, string> = {
  message: 'Mensagem',
  question: 'Pergunta',
  condition: 'Condição',
  schedule: 'Horário',
  handoff: 'Atendente',
  finish: 'Encerrar',
}

export const NODE_KIND_ORDER: FlowNodeKind[] = [
  'message',
  'question',
  'condition',
  'schedule',
  'handoff',
  'finish',
]

/** Separa o que o bot fala do que acontece com o atendimento. */
export const NODE_KIND_GROUPS: Array<{
  /** Chave de tradução do grupo — o `titulo` é o fallback em português. */
  id: 'conversa' | 'acoes'
  titulo: string
  kinds: FlowNodeKind[]
}> = [
  {
    id: 'conversa',
    titulo: 'Conversa',
    kinds: ['message', 'question'],
  },
  {
    id: 'acoes',
    titulo: 'Ações do chat',
    kinds: ['condition', 'schedule', 'handoff', 'finish'],
  },
]

/** Uma linha de ajuda por tipo: o rótulo sozinho não diz o que o bloco faz. */
export const NODE_KIND_HINT: Record<FlowNodeKind, string> = {
  message: 'Fala e segue adiante',
  question: 'Oferece opções e espera a escolha',
  condition: 'Desvia conforme o que foi respondido',
  schedule: 'Desvia pelo horário de atendimento do canal',
  handoff: 'Entrega a conversa para um atendente',
  finish: 'Encerra o atendimento',
}

/** Saídas de um nó, na ordem em que o editor as mostra. */
export function nodeOutgoing(node: FlowNode): NodeId[] {
  switch (node.kind) {
    case 'message':
      return [node.next]
    case 'question':
      return [...node.options.map(option => option.next), node.onExhausted]
    case 'condition':
      return [...node.branches.map(branch => branch.next), node.otherwise]
    case 'schedule':
      return [node.whenOpen, node.whenClosed]
    case 'handoff':
    case 'finish':
      return []
  }
}

/** Quem apontava para o removido fica pendente. Só a entrada precisa de substituto. */
export function removeNode(graph: BotFlowGraph, nodeId: NodeId): BotFlowGraph {
  const removido = graph.nodes.find(node => node.id === nodeId)
  if (!removido) return graph

  const restantes = graph.nodes.filter(node => node.id !== nodeId)
  if (restantes.length === 0) return graph

  const novaEntrada =
    graph.entryNodeId === nodeId
      ? (nodeOutgoing(removido).find(
          target => target !== nodeId && restantes.some(n => n.id === target),
        ) ?? restantes[0].id)
      : graph.entryNodeId

  const nodes = restantes.map((node): FlowNode => {
    // Aponta para si: a convenção de saída sem destino.
    const redirect = (target: NodeId): NodeId =>
      target === nodeId ? node.id : target

    switch (node.kind) {
      case 'message':
        return { ...node, next: redirect(node.next) }
      case 'question':
        return {
          ...node,
          options: node.options.map(option => ({
            ...option,
            next: redirect(option.next),
          })),
          onExhausted: redirect(node.onExhausted),
        }
      case 'condition':
        return {
          ...node,
          branches: node.branches.map(branch => ({
            ...branch,
            next: redirect(branch.next),
          })),
          otherwise: redirect(node.otherwise),
        }
      case 'schedule':
        return {
          ...node,
          whenOpen: redirect(node.whenOpen),
          whenClosed: redirect(node.whenClosed),
        }
      case 'handoff':
      case 'finish':
        return node
    }
  })

  // `settings` passa intacto: a saída de emergência guarda alvo de entrega, não id de bloco.
  return {
    entryNodeId: novaEntrada,
    nodes,
    settings: graph.settings,
  }
}

/** Maior sufixo em uso + 1: pelo tamanho da lista reusaria valor já existente. */
export function nextOptionValue(options: QuestionOption[]): string {
  const maior = options.reduce((max, option) => {
    const match = /^opcao-(\d+)$/.exec(option.value)
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)

  return `opcao-${maior + 1}`
}

/** Próximo id livre no formato `nN`, para não colidir com nó existente. */
export function nextNodeId(graph: BotFlowGraph): NodeId {
  const used = new Set(graph.nodes.map(node => node.id))
  for (let index = 1; index <= used.size + 1; index += 1) {
    const candidate = `n${index}`
    if (!used.has(candidate)) return candidate
  }
  return `n${used.size + 1}`
}

/**
 * Bloco novo com as saídas pendentes: toda saída aponta para o próprio bloco, que é como
 * o grafo representa "sem destino" — o schema exige um id em todo destino. O editor lê
 * isso como pendência e deixa a saída livre para arrastar.
 */
export function makeNode(kind: FlowNodeKind, id: NodeId): FlowNode {
  switch (kind) {
    case 'message':
      return { id, kind, text: '', next: id }
    case 'question':
      return {
        id,
        kind,
        text: '',
        options: [{ label: '', value: 'opcao-1', next: id }],
        maxAttempts: 3,
        onExhausted: id,
      }
    case 'condition':
      return {
        id,
        kind,
        branches: [{ when: { var: 'resposta', op: 'notEmpty' }, next: id }],
        otherwise: id,
      }
    case 'schedule':
      return { id, kind, whenOpen: id, whenClosed: id }
    case 'handoff':
      return { id, kind, text: '', target: { type: 'queue' } }
    case 'finish':
      return { id, kind, text: '' }
  }
}

/**
 * Variáveis que o worker semeia antes do primeiro passo, dos vínculos de CRM do chat.
 *
 * Contrato com a API (`crmVars` em `crm-entities.ts`): renomear aqui quebra todo fluxo
 * publicado que as use.
 */
export const CRM_VAR_LABEL: Record<string, string> = {
  contatoId: 'Contato do CRM',
  leadId: 'Lead do CRM',
  empresaId: 'Empresa do CRM',
  negocioId: 'Negócio do CRM',
}

/**
 * Blocos com o conteúdo já preenchido, oferecidos ao lado dos tipos crus.
 *
 * Não são um `kind` novo — produzem um nó comum, editável como qualquer outro. O que
 * entregam é o preenchimento: quem monta o fluxo não precisa saber que existe uma
 * variável chamada `contatoId` nem qual operador usar.
 */
export type NodeRecipe = {
  id: string
  label: string
  hint: string
  kind: FlowNodeKind
  make: (id: NodeId) => FlowNode
}

export const NODE_RECIPES: NodeRecipe[] = [
  {
    id: 'ja-e-cliente',
    label: 'Já é cliente?',
    hint: 'Desvia se o contato já existe no CRM',
    kind: 'condition',
    make: id => ({
      id,
      kind: 'condition',
      name: 'Já é cliente?',
      recipeId: 'ja-e-cliente',
      // `contatoId` e não `leadId`: o Bitrix abre um lead sozinho no primeiro contato,
      // então lead preenchido não distingue cliente de desconhecido.
      branches: [{ when: { var: 'contatoId', op: 'notEmpty' }, next: id }],
      otherwise: id,
    }),
  },
  {
    id: 'tem-negocio',
    label: 'Tem negócio aberto?',
    hint: 'Desvia se o chat está ligado a um negócio',
    kind: 'condition',
    make: id => ({
      id,
      kind: 'condition',
      name: 'Tem negócio aberto?',
      recipeId: 'tem-negocio',
      branches: [{ when: { var: 'negocioId', op: 'notEmpty' }, next: id }],
      otherwise: id,
    }),
  },
]
