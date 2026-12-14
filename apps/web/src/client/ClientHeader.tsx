import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

type ClientHeaderProps = {
  title: ReactNode
  /** Arrow on the left of the title, going to this address. Not used on "Início". */
  backTo?: string
  /** Something before the title (e.g. the profile photo on "Início") */
  leading?: ReactNode
}

/** Top of the client screens: "Kortakí" and, below it, [← ] Title. */
export function ClientHeader({ title, backTo, leading }: ClientHeaderProps) {
  return (
    <header className="mb-6">
      <p className="text-sm font-bold tracking-tight text-zinc-900">Kortakí</p>
      <div className="mt-4 flex items-center gap-3">
        {backTo && (
          <Link
            to={backTo}
            aria-label="Voltar"
            className="-my-1 -mr-1 -ml-2 flex size-10 shrink-0 items-center justify-center rounded-full text-zinc-900 hover:bg-zinc-100"
          >
            <ChevronLeft className="size-7" aria-hidden />
          </Link>
        )}
        {leading}
        <h1 className="min-w-0 truncate text-2xl font-semibold text-zinc-900">{title}</h1>
      </div>
    </header>
  )
}
