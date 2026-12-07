import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

type PageHeaderProps = {
  title: string
  subtitle?: ReactNode
  /** Shows a "back" arrow to this address */
  backTo?: string
  /** Button on the right of the title (e.g. "Novo") */
  action?: ReactNode
}

export function PageHeader({ title, subtitle, backTo, action }: PageHeaderProps) {
  return (
    <header className="mb-6">
      {backTo && (
        <Link
          to={backTo}
          className="-ml-2 mb-2 inline-flex items-center gap-1 rounded-lg py-1 pr-2 text-sm font-medium text-zinc-600 hover:text-zinc-900"
        >
          <ChevronLeft className="size-5" aria-hidden />
          Voltar
        </Link>
      )}
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-zinc-900">{title}</h1>
        {action}
      </div>
      {subtitle && <p className="mt-1 text-zinc-600">{subtitle}</p>}
    </header>
  )
}
