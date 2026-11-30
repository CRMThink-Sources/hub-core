import {
  Bot,
  CircleHelp,
  ChartColumn,
  FileSignature,
  FileSpreadsheet,
  House,
  Megaphone,
  Plug,
  ScrollText,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  type LucideIcon,
} from 'lucide-react'

/**
 * Ícones de linha do menu lateral, pelo nome. A config de cada app guarda só o nome
 * (texto), e o menu resolve aqui: assim a config continua serializável e pode vir de
 * um Server Component sem passar função para o Client Component.
 */
export const ASIDE_ICONS = {
  home: House,
  plug: Plug,
  bot: Bot,
  send: Send,
  megaphone: Megaphone,
  chart: ChartColumn,
  shield: ShieldCheck,
  logs: ScrollText,
  sparkles: Sparkles,
  help: CircleHelp,
  settings: Settings,
  upload: Upload,
  spreadsheet: FileSpreadsheet,
  signature: FileSignature,
  users: Users,
} as const satisfies Record<string, LucideIcon>

export type AsideIconName = keyof typeof ASIDE_ICONS

/** Nome desconhecido (config mais nova que o menu) não quebra: o item fica sem ícone. */
export function asideIconOf(name: string | undefined): LucideIcon | null {
  if (!name) return null
  return (ASIDE_ICONS as Record<string, LucideIcon>)[name] ?? null
}
