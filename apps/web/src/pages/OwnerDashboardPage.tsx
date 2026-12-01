import { useEffect, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { FullScreenLoader } from '../components/FullScreenLoader'
import { ApiError, apiRequest } from '../lib/api'

type Establishment = {
  id: string
  name: string
  slug: string
}

/** Owner dashboard. Simple page for now: the sections come in the next steps. */
export function OwnerDashboardPage() {
  const { user, token, logout } = useAuth()
  const [establishment, setEstablishment] = useState<Establishment | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    apiRequest<{ establishment: Establishment }>('/owner/establishment', { token })
      .then((data) => setEstablishment(data.establishment))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) logout({ expired: true })
        else setError(err instanceof ApiError ? err.message : 'Erro inesperado.')
      })
  }, [token, logout])

  if (!establishment && !error) return <FullScreenLoader />

  const publicLink = establishment ? `${window.location.origin}/${establishment.slug}` : ''

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard blocked: the link is still visible on screen to copy by hand
    }
  }

  return (
    <div className="min-h-dvh bg-zinc-50 px-5 py-8">
      <main className="mx-auto w-full max-w-sm">
        <div className="flex items-center justify-between">
          <p className="text-xl font-bold tracking-tight text-zinc-900">Kortakí</p>
          <button
            onClick={() => logout()}
            className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-200"
          >
            Sair
          </button>
        </div>

        <FormAlert message={error} />

        {establishment && (
          <>
            <p className="mt-10 text-sm text-zinc-500">Olá, {user?.name.split(' ')[0]}</p>
            <h1 className="mt-1 text-2xl font-semibold text-zinc-900">{establishment.name}</h1>

            <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-zinc-200">
              <h2 className="font-semibold text-zinc-900">Seu link de agendamento</h2>
              <p className="mt-1 text-sm text-zinc-600">
                Compartilhe com seus clientes para eles agendarem.
              </p>
              <p className="mt-4 rounded-xl bg-zinc-100 px-4 py-3 text-sm break-all text-zinc-800">
                {publicLink}
              </p>
              <Button variant="secondary" onClick={copyLink} className="mt-3">
                {copied ? 'Link copiado!' : 'Copiar link'}
              </Button>
            </section>

            <p className="mt-8 text-center text-sm text-zinc-500">
              Em breve: agenda do dia, serviços, profissionais e horários.
            </p>
          </>
        )}
      </main>
    </div>
  )
}
