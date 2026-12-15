import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

type BottomSheetProps = {
  open: boolean
  onClose: () => void
  title: string
  /** Small text under the title (e.g. the address or the number) */
  subtitle?: ReactNode
  children: ReactNode
}

/**
 * Card that slides up from the bottom of the screen, over a dark background.
 * Closes by tapping outside, on the X or with the "back"/Esc key.
 */
export function BottomSheet({ open, onClose, title, subtitle, children }: BottomSheetProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // A tap on the dark background (outside the card) closes it
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      aria-label={title}
      className="m-0 mt-auto max-h-[85dvh] w-full max-w-none bg-transparent p-0 backdrop:bg-black/40 sm:m-auto sm:max-w-md"
    >
      <div className="mx-auto w-full max-w-lg rounded-t-3xl bg-white px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl sm:pb-5">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-zinc-200 sm:hidden" aria-hidden />
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-zinc-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-zinc-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="-mt-1 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

type SheetOptionProps = {
  href: string
  icon: ReactNode
  label: string
  /** Links to other sites/apps open outside the app */
  external?: boolean
  onClick?: () => void
}

/** One option of the card (e.g. "Ligar para o estabelecimento"). */
export function SheetOption({ href, icon, label, external, onClick }: SheetOptionProps) {
  return (
    <a
      href={href}
      onClick={onClick}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className="flex items-center gap-4 rounded-2xl px-3 py-3.5 font-medium text-zinc-900 hover:bg-zinc-50 active:bg-zinc-100"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-zinc-100">{icon}</span>
      {label}
    </a>
  )
}

type SheetButtonProps = {
  icon: ReactNode
  label: string
  onClick: () => void
  /** Red, for something that deletes (e.g. "Remover foto") */
  danger?: boolean
}

/** One option of the card that does something on the spot (instead of opening a link). */
export function SheetButton({ icon, label, onClick, danger = false }: SheetButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-4 rounded-2xl px-3 py-3.5 text-left font-medium hover:bg-zinc-50 active:bg-zinc-100 ${
        danger ? 'text-red-600' : 'text-zinc-900'
      }`}
    >
      <span
        className={`flex size-10 shrink-0 items-center justify-center rounded-full ${danger ? 'bg-red-50' : 'bg-zinc-100'}`}
      >
        {icon}
      </span>
      {label}
    </button>
  )
}
