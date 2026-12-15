import type { ReactNode } from 'react'

type AuthLayoutProps = {
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  /** Small button at the top right (e.g. the sun/moon on "Entrar") */
  headerAction?: ReactNode
}

/** Layout for login and sign-up: one column, made for the phone screen. */
export function AuthLayout({ title, subtitle, children, footer, headerAction }: AuthLayoutProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-card px-5 py-8 dark:bg-page">
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col">
        <div className="flex h-10 items-center justify-between gap-3">
          <p className="text-xl font-bold tracking-tight text-ink">Kortakí</p>
          {headerAction}
        </div>

        <div className="mt-8 mb-8">
          <h1 className="text-2xl font-semibold text-ink">{title}</h1>
          {subtitle && <p className="mt-2 text-ink-muted">{subtitle}</p>}
        </div>

        {children}

        {footer && <div className="mt-8 space-y-3 text-center text-sm text-ink-muted">{footer}</div>}
      </main>
    </div>
  )
}
