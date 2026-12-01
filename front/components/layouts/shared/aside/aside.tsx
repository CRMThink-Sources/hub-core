'use client'

import { usePathname } from 'next/navigation'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageCircleMore } from 'lucide-react'
import { envConfig } from '@/shared/infra/env-config'
import { AsideProps } from '../../types/types'
import { isActiveRoute } from './aside-active'
import { groupAsideLinks } from './aside-groups'
import { asideIconOf } from './aside-icons'

/** Classes comuns do item de menu e do link de suporte, para os dois ficarem iguais. */
const ITEM_BASE =
  'flex items-center gap-3 rounded-lg px-2 py-2 text-sm font-medium no-underline transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--aside-accent)] focus-visible:ring-offset-1'
const ITEM_IDLE =
  'text-[var(--aside-text)] hover:bg-[var(--aside-hover)] hover:text-zinc-900'
const SECTION_LABEL =
  'px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400'

/**
 * Menu lateral dos apps. Seções com rótulo, itens com ícone de linha e um rodapé com
 * idioma, crédito e versão — o mesmo desenho do backoffice do GPT Think.
 *
 * As cores continuam vindo das props de cada app (o ativo usa `activeColor` e
 * `activeTextColor`), então ClickSign, ImportSheet e os demais mantêm a cor da marca.
 * Elas entram como variáveis CSS para o hover e o foco poderem ser classes, e não
 * manipulação de estilo no `onMouseEnter`: isso também dá foco visível pelo teclado.
 *
 * A largura é fixa em 256px porque cada layout reserva o espaço com `ml-64`.
 */
export const Aside = ({
  logo,
  logoSize = 'default',
  homeHref,
  brandIcon,
  brandName,
  links,
  languages,
  onLanguageChange,
  activeRoute,
  bgColor = '#ffffff',
  activeColor = '#d9fce6',
  activeTextColor = '#166534',
  inactiveTextColor = '#52525b',
  hoverColor = '#f4f4f5',
  borderColor = '#e4e4e7',
  accentColor = '#5A997E',
  betaMode,
  linksNamespace,
}: AsideProps) => {
  const pathname = usePathname()
  const { t, i18n } = useTranslation('shared/aside')
  const { t: tLinks } = useTranslation(linksNamespace ?? 'shared/aside')

  const isActive = (href: string) =>
    isActiveRoute({ href, pathname, homeHref, activeRoute })

  const groups = groupAsideLinks(links)

  const vars = {
    backgroundColor: bgColor,
    borderColor,
    '--aside-accent': accentColor,
    '--aside-hover': hoverColor,
    '--aside-text': inactiveTextColor,
  } as CSSProperties

  const logoImage = (
    <img
      src={logo}
      alt="Logo"
      className={
        logoSize === 'lg'
          ? 'mx-auto h-auto w-full max-w-full'
          : 'h-9 w-auto max-w-full'
      }
    />
  )

  return (
    <aside
      style={vars}
      className="fixed top-0 left-0 z-30 flex h-screen w-64 flex-col border-r"
    >
      <div className="px-5 pt-6 pb-4">
        {homeHref ? (
          <Link
            href={homeHref}
            className="inline-block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[var(--aside-accent)]"
          >
            {logoImage}
          </Link>
        ) : (
          logoImage
        )}
      </div>

      <nav
        aria-label={brandName}
        className="flex-1 space-y-6 overflow-y-auto px-3 py-4"
      >
        {groups.map(group => (
          <div key={group.key ?? 'top'}>
            {group.key && (
              <p className={SECTION_LABEL}>{tLinks(`groups.${group.key}`)}</p>
            )}
            <ul className="space-y-0.5">
              {group.links.map(link => {
                const active = isActive(link.href)
                const Icon = asideIconOf(link.iconName)
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      aria-current={active ? 'page' : undefined}
                      className={`${ITEM_BASE} ${active ? '' : ITEM_IDLE}`}
                      style={
                        active
                          ? {
                              backgroundColor: activeColor,
                              color: activeTextColor,
                            }
                          : undefined
                      }
                    >
                      {Icon ? (
                        <Icon
                          aria-hidden
                          className="size-5 shrink-0"
                          strokeWidth={1.75}
                          style={
                            active ? { color: activeTextColor } : undefined
                          }
                        />
                      ) : link.icon ? (
                        <img
                          src={link.icon}
                          alt=""
                          className="size-5 shrink-0"
                        />
                      ) : null}
                      <span>
                        {linksNamespace ? tLinks(link.label) : link.label}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}

        {envConfig.supportUrl && (
          <div>
            <p className={SECTION_LABEL}>{t('suporte')}</p>
            <a
              href={envConfig.supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`${ITEM_BASE} ${ITEM_IDLE}`}
            >
              <MessageCircleMore
                aria-hidden
                className="size-5 shrink-0"
                strokeWidth={1.75}
              />
              <span>{t('falarSuporte')}</span>
            </a>
          </div>
        )}
      </nav>

      <div className="space-y-3 border-t px-4 py-3" style={{ borderColor }}>
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
          <img src={brandIcon} alt="" className="size-4" />
          <span>{t('desenvolvido', { brandName })}</span>
        </p>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {languages.map(lang => {
              const current = (i18n.language ?? '').startsWith(lang.code)
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => onLanguageChange?.(lang.code)}
                  aria-label={lang.code.toUpperCase()}
                  aria-pressed={current}
                  className={`cursor-pointer rounded p-0.5 outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-[var(--aside-accent)] ${
                    current ? 'opacity-100' : 'opacity-50 hover:opacity-100'
                  }`}
                >
                  <img
                    src={lang.flag}
                    alt=""
                    className="size-5 rounded-sm object-cover"
                  />
                </button>
              )
            })}
          </div>
          {betaMode && (
            <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-blue-500">
              {t('versaoBeta')}
            </span>
          )}
        </div>
      </div>
    </aside>
  )
}
