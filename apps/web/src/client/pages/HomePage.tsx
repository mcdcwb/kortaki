import { ChevronRight, Heart, IdCard, RotateCcw, Star, Store } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { Avatar } from '../../components/Avatar'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { AppointmentCard } from '../AppointmentCard'
import { ClientHeader } from '../ClientHeader'
import { CpfSheet } from '../CpfForm'
import { EstablishmentLogo } from '../EstablishmentLogo'
import { ReviewSheet } from '../ReviewSheet'
import { dayInZone, formatDayLong } from '../../lib/format'
import { namesOf } from '../../lib/services'
import { FavoriteButton } from '../FavoriteButton'
import {
  rebookPath,
  type FavoriteEstablishment,
  type LastAppointment,
  useFavorites,
  useLastAppointment,
  useMyAppointments,
  usePendingReview,
} from '../queries'

export function HomePage() {
  const { user } = useAuth()
  const firstName = user?.name.split(' ')[0]

  return (
    <>
      <ClientHeader
        title={`Olá, ${firstName}!`}
        leading={
          <Link to="/perfil" aria-label="Abrir perfil" className="shrink-0 rounded-full">
            <Avatar name={user?.name ?? ''} url={user?.avatarUrl} />
          </Link>
        }
      />

      {user && !user.cpfMasked && <CompleteSignUp />}
      <ReviewPrompt />
      <NextAppointment />
      <Favorites />
      <BookAgain />
    </>
  )
}

/** Accounts from before the CPF existed: asks for it (needed to book). Disappears once informed. */
function CompleteSignUp() {
  const [open, setOpen] = useState(false)

  return (
    <section className="mb-8 flex items-center gap-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
      <IdCard className="size-6 shrink-0 text-amber-800" aria-hidden />
      <p className="min-w-0 flex-1 text-sm font-medium text-amber-900">Complete seu cadastro: adicione seu CPF</p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="shrink-0 rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
      >
        Adicionar
      </button>
      <CpfSheet open={open} onClose={() => setOpen(false)} />
    </section>
  )
}

/** "Como foi seu atendimento na ...?" for the latest completed visit not reviewed yet. */
function ReviewPrompt() {
  const { data } = usePendingReview()
  const [rating, setRating] = useState(0)
  const appointment = data?.appointment
  if (!appointment) return null

  const e = appointment.establishment
  const day = formatDayLong(dayInZone(appointment.startsAt, e.timezone))

  return (
    <section className="mb-8 rounded-2xl bg-white p-4 ring-1 ring-zinc-200">
      <div className="flex items-center gap-3">
        <EstablishmentLogo name={e.name} logoUrl={e.logoUrl} size="size-10" />
        <div className="min-w-0">
          <h2 className="font-semibold text-zinc-900">Como foi seu atendimento na {e.name}?</h2>
          <p className="text-sm text-zinc-500 first-letter:uppercase">
            {appointment.serviceName} com {appointment.professional.name} · {day}
          </p>
        </div>
      </div>
      <div className="mt-3 flex justify-center gap-1" aria-label="Toque para dar sua nota">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setRating(n)}
            aria-label={`${n} ${n === 1 ? 'estrela' : 'estrelas'}`}
            className="rounded-lg p-1.5 active:scale-95"
          >
            <Star className="size-8 fill-white text-zinc-300" aria-hidden />
          </button>
        ))}
      </div>
      <ReviewSheet
        open={rating > 0}
        onClose={() => setRating(0)}
        appointmentId={appointment.id}
        establishmentName={e.name}
        subtitle={`${appointment.serviceName} com ${appointment.professional.name}`}
        initialRating={rating}
      />
    </section>
  )
}

/** The closest booking, if there is one. */
function NextAppointment() {
  const { data } = useMyAppointments()
  const next = data?.upcoming[0]
  if (!next) return null

  return (
    <section className="mb-8">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold text-zinc-900">Seu próximo horário</h2>
        <Link to="/agendamentos" className="text-sm font-semibold text-zinc-600 hover:text-zinc-900">
          Ver todos
        </Link>
      </div>
      <AppointmentCard appointment={next} />
    </section>
  )
}

/** How many favorites the home shows; the rest are in Perfil → Favoritos. */
const FAVORITES_ON_HOME = 3

/** The latest favorites (the API sends the newest first). */
function Favorites() {
  const { data, isPending, error, refetch } = useFavorites()
  const favorites = data?.establishments ?? []

  return (
    <section className="mb-8">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold text-zinc-900">Favoritos</h2>
        {favorites.length > FAVORITES_ON_HOME && (
          <Link to="/perfil/favoritos" className="text-sm font-semibold text-zinc-600 hover:text-zinc-900">
            Ver todos
          </Link>
        )}
      </div>
      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : favorites.length === 0 ? (
        <p className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 text-sm text-zinc-500 ring-1 ring-zinc-200">
          <Heart className="size-5 shrink-0 text-zinc-300" aria-hidden />
          Toque no coração de um estabelecimento para salvar aqui
        </p>
      ) : (
        <EstablishmentList establishments={favorites.slice(0, FAVORITES_ON_HOME)} />
      )}
    </section>
  )
}

/** The latest booking (a completed one first), to book the same again with one tap. */
function BookAgain() {
  const { data, isPending, error, refetch } = useLastAppointment()
  const appointment = data?.appointment

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-zinc-900">Agendar novamente</h2>
      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : !appointment ? (
        <div className="flex flex-col items-center rounded-2xl bg-white px-6 py-8 text-center ring-1 ring-zinc-200">
          <Store className="size-10 text-zinc-300" aria-hidden />
          <p className="mt-3 font-medium text-zinc-900">Você ainda não agendou</p>
          <p className="mt-1 text-sm text-zinc-500">Use o link que o estabelecimento te enviou para marcar um horário.</p>
        </div>
      ) : (
        <BookAgainCard appointment={appointment} />
      )}
    </section>
  )
}

function BookAgainCard({ appointment: a }: { appointment: LastAppointment }) {
  const e = a.establishment
  const day = formatDayLong(dayInZone(a.startsAt, e.timezone))

  return (
    <article className="relative rounded-2xl bg-white p-4 ring-1 ring-zinc-200">
      <Link to={`/${e.slug}`} className="flex items-center gap-3 pr-10">
        <EstablishmentLogo name={e.name} logoUrl={e.logoUrl} />
        <div className="min-w-0">
          <p className="truncate font-medium text-zinc-900">{e.name}</p>
          <p className="truncate text-sm text-zinc-500">{[e.city, e.state].filter(Boolean).join(' - ')}</p>
        </div>
      </Link>
      {/* Outside the link: tapping the heart doesn't open the page */}
      <FavoriteButton establishment={e} className="absolute top-3 right-3" />

      <div className="mt-3 flex items-center gap-3 border-t border-zinc-100 pt-3">
        <Avatar name={a.professional.name} url={a.professional.avatarUrl} size="size-10" textSize="text-base" />
        <div className="min-w-0">
          <p className="text-zinc-900">
            {namesOf(a.services)} <span className="text-zinc-500">com {a.professional.name}</span>
          </p>
          <p className="text-sm text-zinc-500 first-letter:uppercase">{day}</p>
        </div>
      </div>

      <Link
        to={rebookPath(a)}
        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 text-sm font-semibold text-white hover:bg-zinc-800"
      >
        <RotateCcw className="size-4" aria-hidden />
        Agendar novamente
      </Link>
    </article>
  )
}

/** Rows with logo, name, city and the heart (Favoritos). */
function EstablishmentList({ establishments }: { establishments: FavoriteEstablishment[] }) {
  return (
    <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200">
      {establishments.map((e) => (
        <li key={e.slug} className="relative">
          <Link to={`/${e.slug}`} className="flex items-center gap-4 px-4 py-3 hover:bg-zinc-50">
            <EstablishmentLogo name={e.name} logoUrl={e.logoUrl} />
            <div className="min-w-0 flex-1">
              {/* Room on the right for the heart */}
              <p className="truncate pr-10 font-medium text-zinc-900">{e.name}</p>
              <div className="mt-0.5 flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-sm text-zinc-500">
                  {[e.city, e.state].filter(Boolean).join(' - ')}
                </p>
                <span className="flex shrink-0 items-center text-sm font-semibold text-zinc-900">
                  Agendar
                  <ChevronRight className="size-5 text-zinc-400" aria-hidden />
                </span>
              </div>
            </div>
          </Link>
          {/* Outside the link: tapping the heart doesn't open the page */}
          <FavoriteButton establishment={e} className="absolute top-1 right-1" />
        </li>
      ))}
    </ul>
  )
}
