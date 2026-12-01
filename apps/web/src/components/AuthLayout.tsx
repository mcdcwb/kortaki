import type { ReactNode } from 'react'

type AuthLayoutProps = {
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
}

/** Layout for login and sign-up: one column, made for the phone screen. */
export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-white px-5 py-8">
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col">
        <p className="text-xl font-bold tracking-tight text-zinc-900">Kortakí</p>

        <div className="mt-10 mb-8">
          <h1 className="text-2xl font-semibold text-zinc-900">{title}</h1>
          {subtitle && <p className="mt-2 text-zinc-600">{subtitle}</p>}
        </div>

        {children}

        {footer && <div className="mt-8 space-y-3 text-center text-sm text-zinc-600">{footer}</div>}
      </main>
    </div>
  )
}
