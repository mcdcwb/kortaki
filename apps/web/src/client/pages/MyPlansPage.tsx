import { AlertTriangle, CheckCircle2, Loader2, Repeat } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { FormAlert } from '../../components/FormAlert'
import { itemAllowance } from '../../components/PlanItems'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { ApiError } from '../../lib/api'
import { formatPrice } from '../../lib/format'
import { ClientHeader } from '../ClientHeader'
import { EstablishmentLogo } from '../EstablishmentLogo'
import { useCancelSubscription, useMySubscriptions, type MySubscription } from '../queries'

/** "15 de janeiro" */
function formatDay(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' }).format(new Date(iso))
}

/** How long to wait for Stripe's confirmation after paying. */
const CONFIRM_TIMEOUT_MS = 90_000

/**
 * Coming back from Stripe (?assinatura=ok): the plan appears only when
 * Stripe's notice reaches the API, so the list is refreshed until a plan
 * created in the last minutes shows up.
 */
function useWaitingForPayment(subscriptions: MySubscription[] | undefined) {
  const [params] = useSearchParams()
  const returned = params.get('assinatura') === 'ok'
  const [startedAt] = useState(() => Date.now())
  const [timedOut, setTimedOut] = useState(false)
  const confirmed =
    returned && (subscriptions ?? []).some((s) => startedAt - Date.parse(s.createdAt) < 30 * 60_000)
  const waiting = returned && !confirmed && !timedOut

  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setTimedOut(true), CONFIRM_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [waiting])

  return { returned, waiting, confirmed, timedOut }
}

export function MyPlansPage() {
  const [polling, setPolling] = useState(false)
  const { data, isPending, error, refetch } = useMySubscriptions({ refetchInterval: polling ? 3000 : false })
  const payment = useWaitingForPayment(data?.subscriptions)

  useEffect(() => setPolling(payment.waiting), [payment.waiting])

  return (
    <>
      <ClientHeader title="Meus planos" backTo="/perfil" />

      {payment.waiting && (
        <p role="status" className="mb-4 flex items-center gap-3 rounded-2xl bg-accent px-4 py-3 text-sm text-on-accent">
          <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden />
          Confirmando seu pagamento com o Stripe...
        </p>
      )}
      {payment.confirmed && (
        <p role="status" className="mb-4 flex items-center gap-3 rounded-2xl bg-ok-soft px-4 py-3 text-sm text-ok">
          <CheckCircle2 className="size-5 shrink-0" aria-hidden />
          Pagamento confirmado! Seu plano já está valendo.
        </p>
      )}
      {payment.returned && payment.timedOut && !payment.confirmed && (
        <p role="status" className="mb-4 rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn">
          O pagamento ainda não foi confirmado. Isso pode levar alguns minutos: volte a esta tela daqui a pouco.
        </p>
      )}

      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : data.subscriptions.length === 0 ? (
        !payment.waiting && (
          <div className="flex flex-col items-center rounded-2xl bg-card px-6 py-8 text-center ring-1 ring-line">
            <Repeat className="size-10 text-ink-ghost" aria-hidden />
            <p className="mt-3 font-medium text-ink">Você não tem plano</p>
            <p className="mt-1 text-sm text-ink-faint">
              Os planos aparecem na página de cada estabelecimento, quando ele oferece.
            </p>
          </div>
        )
      ) : (
        <div className="space-y-4">
          {data.subscriptions.map((sub) => (
            <SubscriptionCard key={sub.id} subscription={sub} />
          ))}
        </div>
      )}
    </>
  )
}

function SubscriptionCard({ subscription: sub }: { subscription: MySubscription }) {
  const cancel = useCancelSubscription()
  const [error, setError] = useState<string | null>(null)
  const e = sub.establishment

  async function handleCancel() {
    const message = `Cancelar o plano ${sub.plan.name}? Ele continua valendo até ${formatDay(sub.currentPeriodEnd)} e não será mais cobrado.`
    if (!window.confirm(message)) return
    setError(null)
    try {
      await cancel.mutateAsync(sub.id)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível cancelar. Tente novamente.')
    }
  }

  return (
    <article className="rounded-2xl bg-card p-4 ring-1 ring-line">
      <Link to={`/${e.slug}`} className="flex items-center gap-3">
        <EstablishmentLogo name={e.name} logoUrl={e.logoUrl} size="size-10" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{sub.plan.name}</p>
          <p className="truncate text-sm text-ink-faint">
            {e.name} · {formatPrice(sub.plan.priceCents)}/mês
          </p>
        </div>
      </Link>

      {sub.status === 'PAST_DUE' ? (
        <div className="mt-3 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="size-4" aria-hidden />
            Pagamento pendente
          </p>
          <p className="mt-1">
            A cobrança deste mês não passou. Até o pagamento ser feito, o plano não cobre novos agendamentos.
          </p>
          {sub.pendingInvoiceUrl && (
            <a
              href={sub.pendingInvoiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex h-10 items-center rounded-xl bg-danger-solid px-4 font-semibold text-white hover:bg-danger-solid-hover"
            >
              Pagar agora
            </a>
          )}
        </div>
      ) : sub.cancelAtPeriodEnd ? (
        <p className="mt-3 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          Cancelado: vale até <span className="font-semibold">{formatDay(sub.currentPeriodEnd)}</span> e não será mais
          cobrado.
        </p>
      ) : (
        <p className="mt-3 text-sm text-ink-muted">
          Próxima cobrança: <span className="font-semibold text-ink">{formatDay(sub.currentPeriodEnd)}</span>
        </p>
      )}

      <h3 className="mt-4 text-sm font-semibold text-ink">
        Uso deste mês <span className="font-normal text-ink-faint">({formatDay(sub.currentPeriodStart)} a {formatDay(sub.currentPeriodEnd)})</span>
      </h3>
      <ul className="mt-2 space-y-3">
        {sub.items.map((item) => (
          <li key={item.serviceId}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium text-ink">{item.serviceName}</span>
              <span className="shrink-0 text-ink-muted">
                {item.quantityPerMonth !== null
                  ? `${item.used} de ${item.quantityPerMonth} · faltam ${item.remaining}`
                  : item.maxPerWeek !== null
                    ? `${item.usedThisWeek} de ${item.maxPerWeek} nesta semana`
                    : `${item.used} ${item.used === 1 ? 'uso' : 'usos'}`}
              </span>
            </div>
            {item.quantityPerMonth !== null ? (
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-ok-solid"
                  style={{ width: `${Math.min(100, (item.used / item.quantityPerMonth) * 100)}%` }}
                />
              </div>
            ) : (
              <p className="text-xs text-ink-faint">{itemAllowance(item)}</p>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-ink-faint">
        Agendamentos já marcados contam no mês em que acontecem. O que não usar não passa para o mês seguinte.
      </p>

      {error && (
        <div className="mt-3">
          <FormAlert message={error} />
        </div>
      )}
      {!sub.cancelAtPeriodEnd && (
        <button
          type="button"
          onClick={handleCancel}
          disabled={cancel.isPending}
          className="mt-4 flex h-10 w-full items-center justify-center rounded-xl border border-line-strong text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-60"
        >
          {cancel.isPending ? 'Cancelando...' : 'Cancelar assinatura'}
        </button>
      )}
    </article>
  )
}
