import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { ApiError } from '../lib/api'
import { isDemoAccount } from '../lib/documents'
import { Button } from './Button'

export const RESTORE_DEMO_CONFIRM = 'Isso volta todos os dados da demonstração ao padrão. Continuar?'

/** "Restaurar demonstração": only shows on @kortaki.demo accounts. */
export function RestoreDemoButton({ className = '' }: { className?: string }) {
  const { user, restoreDemo } = useAuth()
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  if (!isDemoAccount(user?.email)) return null

  async function handleClick() {
    if (!window.confirm(RESTORE_DEMO_CONFIRM)) return
    setLoading(true)
    setMessage(null)
    try {
      await restoreDemo()
      setMessage({ ok: true, text: 'Demonstração restaurada.' })
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof ApiError ? error.message : 'Não foi possível restaurar agora. Tente novamente.',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className={`rounded-2xl bg-white p-4 ring-1 ring-zinc-200 ${className}`}>
      <h2 className="font-semibold text-zinc-900">Demonstração</h2>
      <p className="mt-1 text-sm text-zinc-500">
        Mexeu à vontade? Volte agendamentos, serviços, planos e dados da barbearia ao padrão.
      </p>
      <Button type="button" variant="secondary" loading={loading} onClick={handleClick} className="mt-3 w-full">
        <RotateCcw className="size-4" aria-hidden />
        Restaurar demonstração
      </Button>
      {message && (
        <p role="status" className={`mt-2 text-sm ${message.ok ? 'text-emerald-700' : 'text-red-600'}`}>
          {message.text}
        </p>
      )}
    </section>
  )
}
