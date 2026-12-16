import { ChevronDown, ChevronRight, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { FormAlert } from '../components/FormAlert'
import { Switch } from '../components/Switch'
import { ApiError } from '../lib/api'

// Pieces shared by the Serviços, Planos and Equipe screens.

/** Small dark "+ Novo" button for the page header. */
export function NewButton({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover"
    >
      <Plus className="size-4" aria-hidden />
      {label}
    </Link>
  )
}

/** Shown when the list is still empty. */
export function EmptyList({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action: ReactNode }) {
  return (
    <section className="flex flex-col items-center rounded-2xl bg-card px-6 py-10 text-center ring-1 ring-line">
      {icon}
      <p className="mt-3 font-medium text-ink">{title}</p>
      <p className="mt-1 mb-5 text-sm text-ink-faint">{text}</p>
      {action}
    </section>
  )
}

/** One row of the list, opening the edit screen. */
export function ListRow({ to, children }: { to: string; children: ReactNode }) {
  return (
    <li>
      <Link to={to} className="flex items-center gap-4 px-5 py-4 hover:bg-soft">
        <div className="min-w-0 flex-1">{children}</div>
        <ChevronRight className="size-5 shrink-0 text-ink-subtle" aria-hidden />
      </Link>
    </li>
  )
}

/** "Ativo" switch, only on the edit screen. */
export function ActiveField({ checked, onChange, help }: { checked: boolean; onChange: (v: boolean) => void; help: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl bg-card p-4 ring-1 ring-line">
      <div>
        <p className="font-medium text-ink">{checked ? 'Ativo' : 'Desativado'}</p>
        <p className="text-sm text-ink-faint">{help}</p>
      </div>
      <Switch checked={checked} onChange={onChange} label="Ativo" />
    </div>
  )
}

/**
 * "Desativados (X)" at the end of the list: collapsible, starts closed.
 * Deleted items never come from the API, so they never show up here.
 */
export function DeactivatedSection({ count, children }: { count: number; children: ReactNode }) {
  if (count === 0) return null
  return (
    <details className="group mt-8">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-ink-soft hover:text-ink">
        Desativados ({count})
        <ChevronDown className="size-4 shrink-0 transition group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="mt-3 divide-y divide-line-soft overflow-hidden rounded-2xl bg-card ring-1 ring-line">{children}</ul>
    </details>
  )
}

type DeactivatedRowProps = {
  /** Edit screen */
  to: string
  children: ReactNode
  /** Question asked before deleting */
  confirmText: string
  onReactivate: () => Promise<unknown>
  onDelete: () => Promise<unknown>
}

/** A deactivated item: opens the edit screen, with "Reativar" and "Excluir" below. */
export function DeactivatedRow({ to, children, confirmText, onReactivate, onDelete }: DeactivatedRowProps) {
  const [busy, setBusy] = useState<'reactivate' | 'delete' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run(action: 'reactivate' | 'delete') {
    if (action === 'delete' && !window.confirm(confirmText)) return
    setError(null)
    setBusy(action)
    try {
      await (action === 'delete' ? onDelete() : onReactivate())
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível concluir. Tente novamente.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <li className="px-5 py-4">
      <Link to={to} className="flex items-center gap-4 rounded-lg hover:text-ink">
        <div className="min-w-0 flex-1">{children}</div>
        <ChevronRight className="size-5 shrink-0 text-ink-subtle" aria-hidden />
      </Link>
      {error && (
        <div className="mt-3">
          <FormAlert message={error} />
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => run('reactivate')}
          disabled={busy !== null}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-ink ring-1 ring-line hover:bg-soft disabled:opacity-60"
        >
          <RotateCcw className="size-4" aria-hidden />
          {busy === 'reactivate' ? 'Reativando...' : 'Reativar'}
        </button>
        <button
          type="button"
          onClick={() => run('delete')}
          disabled={busy !== null}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-60"
        >
          <Trash2 className="size-4" aria-hidden />
          {busy === 'delete' ? 'Excluindo...' : 'Excluir'}
        </button>
      </div>
    </li>
  )
}

/** Shown in place of the list when everything is deactivated. */
export function NoActiveItems({ text }: { text: string }) {
  return <p className="rounded-2xl bg-card px-5 py-4 text-sm text-ink-faint ring-1 ring-line">{text}</p>
}

/** The edit screen was opened with an id that doesn't exist (or was deleted). */
export function NotFound({ text, backTo }: { text: string; backTo: string }) {
  return (
    <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-line">
      <p className="text-ink-soft">{text}</p>
      <Link to={backTo} className="mt-4 inline-block font-semibold text-ink underline">
        Voltar para a lista
      </Link>
    </div>
  )
}
