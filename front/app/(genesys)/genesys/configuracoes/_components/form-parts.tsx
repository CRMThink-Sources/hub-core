export const INPUT_CLASS =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-sm'

export function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">
        {label}
      </span>
      {children}
    </label>
  )
}

export function Hint({ children }: { children: React.ReactNode }) {
  return <span className="mt-1 block text-xs text-slate-500">{children}</span>
}

export function ErrorBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
      {children}
    </div>
  )
}

export function SaveButton({
  saving,
  disabled,
  label = 'Salvar',
  onClick,
}: {
  saving: boolean
  disabled?: boolean
  label?: string
  onClick?: () => void
}) {
  return (
    <button
      type={onClick ? 'button' : 'submit'}
      onClick={onClick}
      disabled={saving || disabled}
      className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
    >
      {saving ? 'Salvando...' : label}
    </button>
  )
}
