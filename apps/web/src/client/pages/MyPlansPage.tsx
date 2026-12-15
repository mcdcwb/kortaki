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
        <p role="status" className="mb-4 flex items-center gap-3 rounded-2xl bg-zinc-900 px-4 py-3 text-sm text-white">
          <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden />
          Confirmando seu pagamento com o Stripe...
        </p>
      )}
      {payment.confirmed && (
        <p role="status" className="mb-4 flex items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="size-5 shrink-0" aria-hidden />
          Pagamento confirmado! Seu plano já está valendo.
        </p>
      )}
      {payment.returned && payment.timedOut && !payment.confirmed && (
        <p role="status" className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          O pagamento ainda não foi confirmado. Isso pode levar alguns minutos: volte a esta tela daqui a pouco.
        </p>
      )}

      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : data.subscriptions.length === 0 ? (
        !payment.waiting && (
          <div className="flex flex-col items-center rounded-2xl bg-white px-6 py-8 text-center ring-1 ring-zinc-200">
            <Repeat className="size-10 text-zinc-300" aria-hidden />
            <p className="mt-3 font-medium text-zinc-900">Você não tem plano</p>
            <p className="mt-1 text-sm text-zinc-500">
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
    <article className="rounded-2xl bg-white p-4 ring-1 ring-zinc-200">
      <Link to={`/${e.slug}`} className="flex items-center gap-3">
        <EstablishmentLogo name={e.name} logoUrl={e.logoUrl} size="size-10" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-zinc-900">{sub.plan.name}</p>
          <p className="truncate text-sm text-zinc-500">
            {e.name} · {formatPrice(sub.plan.priceCents)}/mês
          </p>
        </div>
      </Link>

      {sub.status === 'PAST_DUE' ? (
        <div className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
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
              className="mt-2 inline-flex h-10 items-center rounded-xl bg-red-700 px-4 font-semibold text-white hover:bg-red-800"
            >
              Pagar agora
            </a>
          )}
        </div>
      ) : sub.cancelAtPeriodEnd ? (
        <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Cancelado: vale até <span className="font-semibold">{formatDay(sub.currentPeriodEnd)}</span> e não será mais
          cobrado.
        </p>
      ) : (
        <p className="mt-3 text-sm text-zinc-600">
          Próxima cobrança: <span className="font-semibold text-zinc-900">{formatDay(sub.currentPeriodEnd)}</span>
        </p>
      )}

      <h3 className="mt-4 text-sm font-semibold text-zinc-900">
        Uso deste mês <span className="font-normal text-zinc-500">({formatDay(sub.currentPeriodStart)} a {formatDay(sub.currentPeriodEnd)})</span>
      </h3>
      <ul className="mt-2 space-y-3">
        {sub.items.map((item) => (
          <li key={item.serviceId}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium text-zinc-900">{item.serviceName}</span>
              <span className="shrink-0 text-zinc-600">
                {item.quantityPerMonth !== null
                  ? `${item.used} de ${item.quantityPerMonth} · faltam ${item.remaining}`
                  : item.maxPerWeek !== null
                    ? `${item.usedThisWeek} de ${item.maxPerWeek} nesta semana`
                    : `${item.used} ${item.used === 1 ? 'uso' : 'usos'}`}
              </span>
            </div>
            {item.quantityPerMonth !== null ? (
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-100">
                <div
                  className="h-full rounded-full bg-emerald-600"
                  style={{ width: `${Math.min(100, (item.used / item.quantityPerMonth) * 100)}%` }}
                />
              </div>
            ) : (
              <p className="text-xs text-zinc-500">{itemAllowance(item)}</p>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-zinc-500">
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
          className="mt-4 flex h-10 w-full items-center justify-center rounded-xl border border-zinc-300 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
        >
          {cancel.isPending ? 'Cancelando...' : 'Cancelar assinatura'}
        </button>
      )}
    </article>
  )
}
