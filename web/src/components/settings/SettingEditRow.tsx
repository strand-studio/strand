import type { ReactNode } from 'react'

export function SettingEditRow({
  title,
  value,
  hint,
  actionLabel,
  cancelLabel,
  open,
  onOpen,
  onClose,
  children,
}: {
  title: string
  value?: ReactNode
  hint?: ReactNode
  actionLabel: string
  cancelLabel: string
  open: boolean
  onOpen: () => void
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div className="rounded-xl border border-strand-border/40 bg-strand-bg/40 px-3.5 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-strand-text-muted">{title}</div>
          {value ? (
            <div className="mt-0.5 text-sm text-strand-text break-all">{value}</div>
          ) : null}
          {hint && !open ? (
            <p className="mt-1 text-[11px] leading-5 text-strand-text-muted">{hint}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={open ? onClose : onOpen}
          className="shrink-0 rounded-lg border border-strand-border/50 px-2.5 py-1 text-xs text-strand-text hover:bg-strand-bg"
        >
          {open ? cancelLabel : actionLabel}
        </button>
      </div>
      {open ? <div className="mt-3 space-y-3">{children}</div> : null}
    </div>
  )
}
