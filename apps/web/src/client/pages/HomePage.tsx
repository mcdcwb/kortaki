import { ChevronRight, Store } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { AppointmentCard } from '../AppointmentCard'
import { EstablishmentLogo } from '../EstablishmentLogo'
import { useMyAppointments, useRecentEstablishments } from '../queries'

export function HomePage() {
  const { user } = useAuth()
  const firstName = user?.name.split(' ')[0]

  return (
    <>
      <header className="mb-6">
        <p className="text-sm font-bold tracking-tight text-zinc-900">Kortakí</p>
        <h1 className="mt-4 text-2xl font-semibold text-zinc-900">Olá, {firstName}!</h1>
      </header>

      <NextAppointment />
      <RecentPlaces />
    </>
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

function RecentPlaces() {
  const { data, isPending, error, refetch } = useRecentEstablishments()

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-zinc-900">Onde você já agendou</h2>
      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : data.establishments.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl bg-white px-6 py-8 text-center ring-1 ring-zinc-200">
          <Store className="size-10 text-zinc-300" aria-hidden />
          <p className="mt-3 font-medium text-zinc-900">Você ainda não agendou</p>
          <p className="mt-1 text-sm text-zinc-500">Use o link que o estabelecimento te enviou para marcar um horário.</p>
        </div>
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200">
          {data.establishments.map((e) => (
            <li key={e.slug}>
              <Link to={`/${e.slug}`} className="flex items-center gap-4 px-4 py-3 hover:bg-zinc-50">
                <EstablishmentLogo name={e.name} logoUrl={e.logoUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-zinc-900">{e.name}</p>
                  {(e.city || e.state) && (
                    <p className="truncate text-sm text-zinc-500">{[e.city, e.state].filter(Boolean).join(' - ')}</p>
                  )}
                </div>
                <span className="shrink-0 text-sm font-semibold text-zinc-900">Agendar</span>
                <ChevronRight className="size-5 shrink-0 text-zinc-400" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
