import { BadgeCheck, ChevronDown, ChevronRight, Clock, Repeat, Star, Store } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { authLink } from '../auth/redirect'
import { FAVORITE_AFTER_LOGIN, FavoriteButton } from '../client/FavoriteButton'
import { usePlanPrices } from '../client/plan-prices'
import { useMySubscriptions, useSubscribe, useToggleFavorite } from '../client/queries'
import { FormAlert } from '../components/FormAlert'
import { PlanItems } from '../components/PlanItems'
import { PlanNote, PlanPrice } from '../components/PlanPrice'
import { ErrorBlock, LoadingBlock } from '../components/QueryState'
import { ReviewItem } from '../components/ReviewItem'
import { formatRating, reviewCountLabel } from '../components/Stars'
import { ApiError } from '../lib/api'
import { formatDuration, formatPrice, weekdayOfDay } from '../lib/format'
import { usePublicPage, type BusinessDay, type PublicPage } from './api'
import { ContactInfo } from './ContactInfo'
import { DEMO_ONLY_MESSAGE, demoBlockedAt } from '../lib/demo'

/** Public page of a business: kortaki.com/<slug>. Opens without login. */
export function EstablishmentPage() {
  const { slug = '' } = useParams()
  const { data, isPending, error, refetch } = usePublicPage(slug)

  return (
    <div className="min-h-dvh bg-zinc-50">
      <main className="mx-auto w-full max-w-lg pb-10">
        {isPending ? (
          <LoadingBlock />
        ) : error ? (
          error instanceof ApiError && error.status === 404 ? (
            <NotFoundPage />
          ) : (
            <div className="px-5 pt-10">
              <ErrorBlock error={error} onRetry={refetch} />
            </div>
          )
        ) : (
          <Page data={data} />
        )}
      </main>
    </div>
  )
}

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-center px-6 pt-24 text-center">
      <Store className="size-12 text-zinc-300" aria-hidden />
      <h1 className="mt-4 text-xl font-semibold text-zinc-900">Página não encontrada</h1>
      <p className="mt-2 text-zinc-600">Confira se o link está certo ou peça um novo link ao estabelecimento.</p>
    </div>
  )
}

/** A demo account on a real business's page: says where it can book. */
function DemoOnlyNotice({ slug }: { slug: string }) {
  const { user } = useAuth()
  if (!demoBlockedAt(user?.email, slug)) return null
  return (
    <p role="status" className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
      {DEMO_ONLY_MESSAGE}
    </p>
  )
}

function Page({ data }: { data: PublicPage }) {
  const { establishment: e, services } = data
  const bookingPath = `/${e.slug}/agendar`
  useFavoriteAfterLogin(e)

  return (
    <>
      {/* Cover + logo */}
      <div className="relative aspect-[16/7] bg-gradient-to-br from-zinc-700 to-zinc-900 sm:rounded-b-2xl sm:overflow-hidden">
        {e.coverUrl && <img src={e.coverUrl} alt="" className="size-full object-cover" />}
        <FavoriteButton
          establishment={e}
          variant="light"
          className="absolute top-[calc(0.75rem+env(safe-area-inset-top))] right-3"
        />
      </div>
      <div className="px-5">
        {/* relative z-10: drawn above the cover (which is relative because of the heart) */}
        <div className="relative z-10 -mt-12 size-24 overflow-hidden rounded-full bg-white ring-4 ring-zinc-50">
          {e.logoUrl ? (
            <img src={e.logoUrl} alt={`Logo de ${e.name}`} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center bg-zinc-200 text-3xl font-semibold text-zinc-600">
              {e.name.charAt(0).toUpperCase()}
            </div>
          )}
        </div>

        <h1 className="mt-3 text-2xl font-semibold text-zinc-900">{e.name}</h1>
        <RatingLine rating={data.rating} />
        {e.description && <p className="mt-1 whitespace-pre-line text-zinc-600">{e.description}</p>}

        <ContactInfo establishment={e} />

        <DemoOnlyNotice slug={e.slug} />

        {services.length > 0 && (
          <Link
            to={bookingPath}
            className="mt-6 flex h-12 w-full items-center justify-center rounded-xl bg-zinc-900 text-base font-semibold text-white hover:bg-zinc-800"
          >
            Agendar horário
          </Link>
        )}

        <ServicesSection services={services} bookingPath={bookingPath} slug={e.slug} />

        <PlansSection data={data} />

        <WeekHours days={data.businessHours} today={weekdayOfDay(data.bookingWindow.firstDay)} />

        <ReviewsSection data={data} />

        <ClientFooter slug={e.slug} />
      </div>
    </>
  )
}

/** "★ 4,8 · 23 avaliações" under the name; jumps to the "Avaliações" section. */
function RatingLine({ rating }: { rating: PublicPage['rating'] }) {
  if (rating.count === 0 || rating.average === null) return null
  return (
    <a href="#avaliacoes" className="mt-1 inline-flex items-center gap-1.5 text-sm text-zinc-700 hover:underline">
      <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden />
      <span className="font-semibold text-zinc-900">{formatRating(rating.average)}</span>
      <span className="text-zinc-500">· {reviewCountLabel(rating.count)}</span>
    </a>
  )
}

/** The latest reviews and "Ver todas". */
function ReviewsSection({ data }: { data: PublicPage }) {
  const { rating, latestReviews, establishment } = data
  if (rating.count === 0 || rating.average === null) return null

  return (
    <section id="avaliacoes" className="mt-8 scroll-mt-6">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-zinc-900">
          <Star className="size-5 fill-amber-400 text-amber-400" aria-hidden />
          Avaliações
          <span className="text-base font-normal text-zinc-500">
            {formatRating(rating.average)} · {reviewCountLabel(rating.count)}
          </span>
        </h2>
      </div>
      <div className="divide-y divide-zinc-100 rounded-2xl bg-white px-5 ring-1 ring-zinc-200">
        {latestReviews.map((review) => (
          <ReviewItem key={review.id} review={review} />
        ))}
      </div>
      {rating.count > latestReviews.length && (
        <Link
          to={`/${establishment.slug}/avaliacoes`}
          className="mt-3 flex h-12 w-full items-center justify-center rounded-xl border border-zinc-300 bg-white text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
        >
          Ver todas as {reviewCountLabel(rating.count)}
        </Link>
      )}
    </section>
  )
}

/** Subscription plans: what each one includes, the price and "Assinar". */
function PlansSection({ data }: { data: PublicPage }) {
  const { plans, establishment } = data
  const { user } = useAuth()
  const { data: mine } = useMySubscriptions()
  const subscribe = useSubscribe()
  const [error, setError] = useState<string | null>(null)
  if (plans.length === 0) return null

  // One plan per business: the client's current one here, if any
  const current = mine?.subscriptions.find((s) => s.establishment.slug === establishment.slug)

  async function handleSubscribe(planId: string) {
    setError(null)
    try {
      await subscribe.mutateAsync(planId)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível abrir o pagamento. Tente novamente.')
    }
  }

  return (
    <section id="planos" className="mt-8 scroll-mt-6">
      <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold text-zinc-900">
        <Repeat className="size-5 text-zinc-400" aria-hidden />
        Planos
      </h2>
      <p className="mb-3 text-sm text-zinc-500">Pague por mês e agende sem pagar no local. Cancele quando quiser.</p>
      {error && (
        <div className="mb-3">
          <FormAlert message={error} />
        </div>
      )}
      <div className="space-y-3">
        {plans.map((plan) => {
          const isMine = current?.plan.id === plan.id
          return (
            <article
              key={plan.id}
              className={`rounded-2xl bg-white p-5 ring-1 ${isMine ? 'ring-2 ring-emerald-600' : 'ring-zinc-200'}`}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-semibold text-zinc-900">{plan.name}</h3>
                <p className="shrink-0 text-right">
                  <span className="font-semibold text-zinc-900">{formatPrice(plan.priceCents)}</span>
                  <span className="text-sm text-zinc-500">/mês</span>
                </p>
              </div>
              {plan.description && <p className="mt-1 text-sm text-zinc-600">{plan.description}</p>}
              <div className="mt-3">
                <PlanItems items={plan.items} />
              </div>

              <div className="mt-4">
                {isMine ? (
                  <Link
                    to="/perfil/planos"
                    className="flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-50 text-sm font-semibold text-emerald-800"
                  >
                    <BadgeCheck className="size-4" aria-hidden />
                    Seu plano · ver uso do mês
                  </Link>
                ) : user?.role === 'OWNER' ? null : current ? (
                  <p className="text-center text-sm text-zinc-500">Você já assina outro plano aqui.</p>
                ) : !data.paymentsEnabled ? (
                  <p className="text-center text-sm text-zinc-500">Assinatura online indisponível no momento.</p>
                ) : !user ? (
                  <Link
                    to={authLink('/entrar', `/${establishment.slug}#planos`)}
                    className="flex h-11 items-center justify-center rounded-xl bg-zinc-900 text-sm font-semibold text-white hover:bg-zinc-800"
                  >
                    Entrar para assinar
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSubscribe(plan.id)}
                    disabled={subscribe.isPending}
                    className="flex h-11 w-full items-center justify-center rounded-xl bg-zinc-900 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60"
                  >
                    {subscribe.isPending && subscribe.variables === plan.id ? 'Abrindo pagamento...' : 'Assinar'}
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

/** "Serviços" opens and closes with the arrow on the right. Starts open. */
type ServicesSectionProps = { services: PublicPage['services']; bookingPath: string; slug: string }

function ServicesSection({ services, bookingPath, slug }: ServicesSectionProps) {
  // Logged-in client with a plan here: the services of the plan show R$ 0,00 (estimate for now)
  const planPriceOf = usePlanPrices(slug)
  const [open, setOpen] = useState(true)
  const listId = useId()

  return (
    <section className="mt-8">
      <h2 className="mb-3">
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-controls={listId}
          className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between rounded-xl px-2 py-1 text-lg font-semibold text-zinc-900 hover:bg-zinc-100"
        >
          Serviços
          <ChevronDown
            className={`size-5 text-zinc-500 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden
          />
        </button>
      </h2>
      <div id={listId} hidden={!open}>
        {services.length === 0 ? (
          <p className="rounded-2xl bg-white p-5 text-center text-zinc-600 ring-1 ring-zinc-200">
            Este estabelecimento ainda não abriu a agenda online.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200">
            {services.map((service) => {
              const plan = planPriceOf(service.id)
              return (
                <li key={service.id}>
                  <Link
                    to={`${bookingPath}?servico=${service.id}`}
                    className="flex items-center gap-4 px-5 py-4 hover:bg-zinc-50"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-zinc-900">{service.name}</p>
                      {service.description && <p className="text-sm text-zinc-500">{service.description}</p>}
                      <p className="mt-0.5 text-sm text-zinc-600">{formatDuration(service.durationMinutes)}</p>
                      {plan && (
                        <div className="mt-1">
                          <PlanNote plan={plan} />
                        </div>
                      )}
                    </div>
                    <PlanPrice
                      cents={service.priceCents}
                      covered={plan?.limitReached === null}
                      className="shrink-0 font-semibold text-zinc-900"
                    />
                    <ChevronRight className="size-5 shrink-0 text-zinc-400" aria-hidden />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}

/**
 * A visitor who tapped the heart logs in and comes back with "?favoritar=1":
 * favorite the business for them and clean the address.
 */
function useFavoriteAfterLogin(establishment: PublicPage['establishment']) {
  const [params, setParams] = useSearchParams()
  const { user, loading } = useAuth()
  const toggle = useToggleFavorite()
  const done = useRef(false)
  const wanted = params.get(FAVORITE_AFTER_LOGIN) !== null

  useEffect(() => {
    if (!wanted || loading || done.current) return
    done.current = true
    if (user?.role === 'CLIENT') toggle.mutate({ establishment, favorite: true })
    setParams(
      (current) => {
        current.delete(FAVORITE_AFTER_LOGIN)
        return current
      },
      { replace: true },
    )
  }, [wanted, loading, user, establishment, toggle, setParams])
}

const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0] // Monday first

/** "09:00 – 18:00" or "09:00 – 12:00 · 13:00 – 18:00" when there's a break. */
function dayHours(day: BusinessDay): string {
  if (!day.open) return 'Fechado'
  if (day.breakStartsAt && day.breakEndsAt) {
    return `${day.opensAt} – ${day.breakStartsAt} · ${day.breakEndsAt} – ${day.closesAt}`
  }
  return `${day.opensAt} – ${day.closesAt}`
}

function WeekHours({ days, today }: { days: BusinessDay[]; today: number }) {
  if (!days.some((d) => d.open)) return null

  return (
    <section className="mt-8">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-zinc-900">
        <Clock className="size-5 text-zinc-400" aria-hidden />
        Horário de funcionamento
      </h2>
      <ul className="divide-y divide-zinc-100 rounded-2xl bg-white px-5 ring-1 ring-zinc-200">
        {DISPLAY_ORDER.map((weekday) => {
          const day = days.find((d) => d.weekday === weekday)!
          const isToday = weekday === today
          return (
            <li
              key={weekday}
              className={`flex justify-between gap-4 py-3 text-sm ${isToday ? 'font-semibold text-zinc-900' : 'text-zinc-700'}`}
            >
              <span>
                {DAY_NAMES[weekday]}
                {isToday && <span className="font-normal text-zinc-500"> (hoje)</span>}
              </span>
              <span className={`text-right ${day.open ? '' : 'text-zinc-400'}`}>{dayHours(day)}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Logged-in client: link to their bookings. Otherwise: "Entrar ou criar conta". */
function ClientFooter({ slug }: { slug: string }) {
  const { user } = useAuth()

  return (
    <p className="mt-10 text-center text-sm text-zinc-500">
      {user?.role === 'CLIENT' ? (
        <Link to="/agendamentos" className="font-semibold text-zinc-900 underline">
          Ver meus agendamentos
        </Link>
      ) : !user ? (
        // Both come back to this page, logged in
        <>
          <Link to={authLink('/entrar', `/${slug}`)} className="font-semibold text-zinc-900 underline">
            Entrar
          </Link>
          {' ou '}
          <Link to={authLink('/cadastro', `/${slug}`)} className="font-semibold text-zinc-900 underline">
            criar conta
          </Link>
        </>
      ) : null}
      <span className="mt-4 block text-xs text-zinc-400">Agendamento online por Kortakí</span>
    </p>
  )
}
