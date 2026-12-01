import { useAuth } from '../auth/auth-context'
import { Button } from '../components/Button'

/** Client area. Simple page for now: booking comes in the next steps. */
export function ClientHomePage() {
  const { user, logout } = useAuth()
  const firstName = user?.name.split(' ')[0]

  return (
    <div className="min-h-dvh bg-white px-5 py-8">
      <main className="mx-auto w-full max-w-sm">
        <p className="text-xl font-bold tracking-tight text-zinc-900">Kortakí</p>

        <h1 className="mt-10 text-2xl font-semibold text-zinc-900">Olá, {firstName}!</h1>
        <p className="mt-2 text-zinc-600">Seus agendamentos vão aparecer aqui.</p>

        <Button variant="secondary" onClick={() => logout()} className="mt-10">
          Sair
        </Button>
      </main>
    </div>
  )
}
