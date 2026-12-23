import { CreditCard, ExternalLink } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ApiError } from '../lib/api'
import { usePaymentsAccount, usePaymentsLink, type PaymentsAccountState } from './queries'

const STATE_LABEL: Record<PaymentsAccountState, { label: string; className: string }> = {
  NOT_CONNECTED: { label: 'Não conectado', className: 'bg-muted text-ink-muted' },
  PENDING: { label: 'Cadastro pendente', className: 'bg-warn-soft text-warn' },
  ACTIVE: { label: 'Ativo', className: 'bg-ok-soft text-ok' },
}

const STATE_TEXT: Record<PaymentsAccountState, string> = {
  NOT_CONNECTED:
    'Conecte uma conta no Stripe para vender planos. O dinheiro das assinaturas cai direto na sua conta.',
  PENDING: 'Falta concluir o cadastro no Stripe. Enquanto isso, os clientes não conseguem assinar seus planos.',
  ACTIVE: 'Você recebe os pagamentos dos planos na sua conta do Stripe, que repassa para o seu banco.',
}

/**
 * Ajustes → "Receber pagamentos": the business's own Stripe account (Stripe Connect).
 * Sign-up happens on Stripe's pages; coming back lands on /painel/ajustes?stripe=voltou
 * (or ?stripe=expirou when the link expired: a new one is asked for by itself).
 */
export function PaymentsAccountCard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [returned, setReturned] = useState(false)
  // Just back from Stripe: checks again every few seconds while it's pending
  const { data, refetch } = usePaymentsAccount(returned)
  const link = usePaymentsLink()
  const [error, setError] = useState<string | null>(null)
  const handled = useRef(false)

  async function open(kind: 'onboarding' | 'dashboard') {
    setError(null)
    try {
      const { url } = await link.mutateAsync(kind)
      // Single-use link: open it right away
      window.location.assign(url)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível abrir o Stripe. Tente novamente.')
    }
  }

  // Back from Stripe's sign-up (or its link expired)
  useEffect(() => {
    const back = searchParams.get('stripe')
    if (!back || handled.current) return
    handled.current = true
    setSearchParams(
      (params) => {
        params.delete('stripe')
        return params
      },
      { replace: true },
    )
    if (back === 'voltou') {
      setReturned(true)
      refetch()
    } else if (back === 'expirou') {
      open('onboarding')
    }
  }, [searchParams])

  if (!data) return null
  const state = STATE_LABEL[data.state]

  return (
    <section
      id="receber-pagamentos"
      className="mb-4 scroll-mt-6 rounded-2xl bg-card p-5 ring-1 ring-line"
      aria-labelledby="receber-pagamentos-title"
    >
      <div className="flex items-start gap-3">
        <CreditCard className="mt-0.5 size-6 shrink-0 text-ink-faint" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="receber-pagamentos-title" className="font-medium text-ink">
              Receber pagamentos
            </h2>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${state.className}`}>{state.label}</span>
          </div>

          {data.demo ? (
            <p className="mt-1 text-sm text-ink-faint">
              Na demonstração não dá para conectar uma conta. Num estabelecimento de verdade, o dono faz o cadastro no
              Stripe e recebe o dinheiro dos planos direto na conta dele.
            </p>
          ) : !data.available ? (
            <p className="mt-1 text-sm text-ink-faint">O pagamento online não está disponível no momento.</p>
          ) : (
            <>
              <p className="mt-1 text-sm text-ink-faint">{STATE_TEXT[data.state]}</p>
              {returned && data.state === 'PENDING' && (
                <p className="mt-2 text-sm text-ink-muted" role="status">
                  Se você concluiu o cadastro, o Stripe pode levar alguns minutos para conferir. Esta tela atualiza
                  sozinha.
                </p>
              )}
              {error && (
                <p className="mt-2 text-sm text-danger" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Below the icon row, so it takes the whole width of the card (centered) */}
      {!data.demo &&
        data.available &&
        (data.state === 'ACTIVE' ? (
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={() => open('dashboard')}
              disabled={link.isPending}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink underline disabled:opacity-60"
            >
              {link.isPending ? 'Abrindo...' : 'Ver pagamentos e repasses no Stripe'}
              <ExternalLink className="size-4" aria-hidden />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => open('onboarding')}
            disabled={link.isPending}
            className="mt-4 flex h-11 w-full items-center justify-center rounded-xl bg-accent text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
          >
            {link.isPending ? 'Abrindo o Stripe...' : data.state === 'PENDING' ? 'Continuar cadastro' : 'Conectar conta'}
          </button>
        ))}
    </section>
  )
}
