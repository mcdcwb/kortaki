import { ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { FormAlert } from '../components/FormAlert'
import { Switch } from '../components/Switch'
import { ApiError } from '../lib/api'
import { useDeleteItem } from './queries'

// Pieces shared by the Serviços and Equipe screens.

/** Small dark "+ Novo" button for the page header. */
export function NewButton({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-sm font-semibold text-white hover:bg-zinc-800"
    >
      <Plus className="size-4" aria-hidden />
      {label}
    </Link>
  )
}

/** Shown when the list is still empty. */
export function EmptyList({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action: ReactNode }) {
  return (
    <section className="flex flex-col items-center rounded-2xl bg-white px-6 py-10 text-center ring-1 ring-zinc-200">
      {icon}
      <p className="mt-3 font-medium text-zinc-900">{title}</p>
      <p className="mt-1 mb-5 text-sm text-zinc-500">{text}</p>
      {action}
    </section>
  )
}

/** One row of the list, opening the edit screen. */
export function ListRow({ to, children }: { to: string; children: ReactNode }) {
  return (
    <li>
      <Link to={to} className="flex items-center gap-4 px-5 py-4 hover:bg-zinc-50">
        <div className="min-w-0 flex-1">{children}</div>
        <ChevronRight className="size-5 shrink-0 text-zinc-400" aria-hidden />
      </Link>
    </li>
  )
}

export function InactiveBadge() {
  return (
    <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
      Desativado
    </span>
  )
}

/** "Ativo" switch, only on the edit screen. */
export function ActiveField({ checked, onChange, help }: { checked: boolean; onChange: (v: boolean) => void; help: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl bg-white p-4 ring-1 ring-zinc-200">
      <div>
        <p className="font-medium text-zinc-900">{checked ? 'Ativo' : 'Desativado'}</p>
        <p className="text-sm text-zinc-500">{help}</p>
      </div>
      <Switch checked={checked} onChange={onChange} label="Ativo" />
    </div>
  )
}

type DeleteSectionProps = {
  kind: 'services' | 'professionals'
  id: string
  name: string
  label: string
  /** Where to go after deleting */
  backTo: string
}

/** "Excluir" button at the bottom of the edit screen, asking for confirmation first. */
export function DeleteSection({ kind, id, name, label, backTo }: DeleteSectionProps) {
  const remove = useDeleteItem(kind)
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  async function handleDelete() {
    if (!window.confirm(`Excluir "${name}"? Isso não pode ser desfeito.`)) return
    setError(null)
    try {
      await remove.mutateAsync(id)
      navigate(backTo, { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível excluir. Tente novamente.')
    }
  }

  return (
    <div className="mt-8 border-t border-zinc-200 pt-6">
      <FormAlert message={error} />
      <button
        type="button"
        onClick={handleDelete}
        disabled={remove.isPending}
        className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-base font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
      >
        <Trash2 className="size-5" aria-hidden />
        {remove.isPending ? 'Excluindo...' : label}
      </button>
    </div>
  )
}

/** The edit screen was opened with an id that doesn't exist (or was deleted). */
export function NotFound({ text, backTo }: { text: string; backTo: string }) {
  return (
    <div className="rounded-2xl bg-white p-6 text-center ring-1 ring-zinc-200">
      <p className="text-zinc-700">{text}</p>
      <Link to={backTo} className="mt-4 inline-block font-semibold text-zinc-900 underline">
        Voltar para a lista
      </Link>
    </div>
  )
}
