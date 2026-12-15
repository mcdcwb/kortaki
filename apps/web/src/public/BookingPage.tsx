import { BadgeCheck, CalendarCheck, ChevronLeft, ChevronRight, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { AddToCalendarButton } from '../client/AddToCalendarButton'
import { Avatar } from '../components/Avatar'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { ErrorBlock, LoadingBlock } from '../components/QueryState'
import { ApiError } from '../lib/api'
import { dayParts, daysBetween, formatDayLong, formatDuration, formatPrice, weekdayOfDay } from '../lib/format'
import {
  useBookAppointment,
  useCoverage,
  useFreeTimes,
  usePublicPage,
  type BookedAppointment,
  type PublicPage,
  type PublicService,
} from './api'
import { NotFoundPage } from './EstablishmentPage'

// Booking flow: serviço -> profissional -> dia e horário -> confirmar.
// Each choice is saved in the address (?servico=&profissional=&dia=&hora=),
// so after logging in the client comes back to the exact same step.

/** "profissional=qualquer" in the address = "qualquer um" */
const ANY = 'qualquer'

export function BookingPage() {
  const { slug = '' } = useParams()
  const { data, isPending, error, refetch } = usePublicPage(slug)

  return (
    <div className="min-h-dvh bg-zinc-50">
      <main className="mx-auto w-full max-w-lg px-5 pt-4 pb-10">
        {isPending ? (
          <LoadingBlock />
        ) : error ? (
          error instanceof ApiError && error.status === 404 ? (
            <NotFoundPage />
          ) : (
            <div className="pt-6">
              <ErrorBlock error={error} onRetry={refetch} />
            </div>
          )
        ) : (
          <BookingFlow data={data} />
        )}
      </main>
    </div>
  )
}

type Changes = Partial<Record<'servico' | 'profissional' | 'dia' | 'hora', string | null>>

function BookingFlow({ data }: { data: PublicPage }) {
  const [params, setParams] = useSearchParams()
  const [booked, setBooked] = useState<{ appointment: BookedAppointment; day: string; time: string } | null>(null)
  const { firstDay, lastDay } = data.bookingWindow
  const slug = data.establishment.slug

  /** Changes the choices in the address. "replace" doesn't create a new "back" step. */
  function update(changes: Changes, replace = false) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace })
  }

  // ─── Read the choices from the address (ignoring invalid ones) ───
  const service = data.services.find((s) => s.id === params.get('servico'))
  const onlyOne = service?.professionalIds.length === 1 ? service.professionalIds[0] : null
  const proParam = params.get('profissional')

  /** undefined = not chosen yet; null = "qualquer um" */
  let professionalId: string | null | undefined
  if (service) {
    if (onlyOne) professionalId = onlyOne // only one person does it: no need to ask
    else if (proParam === ANY) professionalId = null
    else if (proParam && service.professionalIds.includes(proParam)) professionalId = proParam
  }

  const isOpen = (day: string) => data.businessHours[weekdayOfDay(day)].open
  const dayParam = params.get('dia')
  const day = dayParam && dayParam >= firstDay && dayParam <= lastDay && isOpen(dayParam) ? dayParam : null
  const time = day && /^\d{2}:\d{2}$/.test(params.get('hora') ?? '') ? params.get('hora') : null

  // ─── Which step to show ───
  if (booked) {
    return <Success data={data} {...booked} />
  }

  if (!service) {
    return (
      <Step title="Escolha o serviço" back={{ to: `/${slug}` }} name={data.establishment.name}>
        <ServiceStep services={data.services} onPick={(id) => update({ servico: id, profissional: null, dia: null, hora: null })} />
      </Step>
    )
  }

  if (professionalId === undefined) {
    return (
      <Step title="Com quem?" back={{ onClick: () => update({ servico: null }) }} name={data.establishment.name}>
        <ProfessionalStep
          data={data}
          service={service}
          onPick={(id) => update({ profissional: id ?? ANY, dia: null, hora: null })}
        />
      </Step>
    )
  }

  if (!day || !time) {
    // Back: to the professional choice, or to the services if there was nothing to choose
    const back = onlyOne
      ? () => update({ servico: null, profissional: null, dia: null, hora: null })
      : () => update({ profissional: null, dia: null, hora: null })

    return (
      <Step title="Escolha o dia e o horário" back={{ onClick: back }} name={data.establishment.name}>
        <DateTimeStep
          data={data}
          service={service}
          professionalId={professionalId}
          day={day ?? daysBetween(firstDay, lastDay).find(isOpen) ?? null}
          onPickDay={(d) => update({ dia: d, hora: null }, true)}
          onPickTime={(d, t) => update({ dia: d, hora: t })}
        />
      </Step>
    )
  }

  return (
    <Step title="Confirme seu agendamento" back={{ onClick: () => update({ hora: null }) }} name={data.establishment.name}>
      <ConfirmStep
        data={data}
        service={service}
        professionalId={professionalId}
        day={day}
        time={time}
        onBooked={(appointment) => {
          setBooked({ appointment, day, time })
          // Clean address: reloading the page doesn't try to book the same time again
          setParams({}, { replace: true })
        }}
        onPickAnotherTime={() => update({ hora: null })}
      />
    </Step>
  )
}

// ─── Layout of each step ─────────────────────────────────

type StepProps = {
  title: string
  name: string
  back: { to: string } | { onClick: () => void }
  children: ReactNode
}

function Step({ title, name, back, children }: StepProps) {
  const backClass =
    '-ml-2 mb-2 inline-flex items-center gap-1 rounded-lg py-1 pr-2 text-sm font-medium text-zinc-600 hover:text-zinc-900'
  const backContent = (
    <>
      <ChevronLeft className="size-5" aria-hidden />
      Voltar
    </>
  )

  return (
    <>
      <header className="mb-6">
        {'to' in back ? (
          <Link to={back.to} className={backClass}>
            {backContent}
          </Link>
        ) : (
          <button type="button" onClick={back.onClick} className={backClass}>
            {backContent}
          </button>
        )}
        <p className="text-sm text-zinc-500">{name}</p>
        <h1 className="text-2xl font-semibold text-zinc-900">{title}</h1>
      </header>
      {children}
    </>
  )
}

const listClass = 'divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200'
const rowClass = 'flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-zinc-50'

// ─── 1. Service ──────────────────────────────────────────

function ServiceStep({ services, onPick }: { services: PublicService[]; onPick: (id: string) => void }) {
  if (services.length === 0) {
    return (
      <p className="rounded-2xl bg-white p-5 text-center text-zinc-600 ring-1 ring-zinc-200">
        Este estabelecimento ainda não abriu a agenda online.
      </p>
    )
  }

  return (
    <ul className={listClass}>
      {services.map((service) => (
        <li key={service.id}>
          <button type="button" onClick={() => onPick(service.id)} className={rowClass}>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-zinc-900">{service.name}</p>
              {service.description && <p className="text-sm text-zinc-500">{service.description}</p>}
              <p className="mt-0.5 text-sm text-zinc-600">{formatDuration(service.durationMinutes)}</p>
            </div>
            <span className="shrink-0 font-semibold text-zinc-900">{formatPrice(service.priceCents)}</span>
            <ChevronRight className="size-5 shrink-0 text-zinc-400" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  )
}

// ─── 2. Professional ─────────────────────────────────────

type ProfessionalStepProps = {
  data: PublicPage
  service: PublicService
  onPick: (id: string | null) => void
}

function ProfessionalStep({ data, service, onPick }: ProfessionalStepProps) {
  const professionals = data.professionals.filter((p) => service.professionalIds.includes(p.id))

  return (
    <>
      <p className="mb-3 text-sm text-zinc-600">
        {service.name} · {formatDuration(service.durationMinutes)} · {formatPrice(service.priceCents)}
      </p>
      <ul className={listClass}>
        <li>
          <button type="button" onClick={() => onPick(null)} className={rowClass}>
            <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white">
              <Users className="size-5" aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-zinc-900">Qualquer um</p>
              <p className="text-sm text-zinc-500">Mostra mais horários livres</p>
            </div>
            <ChevronRight className="size-5 shrink-0 text-zinc-400" aria-hidden />
          </button>
        </li>
        {professionals.map((pro) => (
          <li key={pro.id}>
            <button type="button" onClick={() => onPick(pro.id)} className={rowClass}>
              <Avatar name={pro.name} url={pro.avatarUrl} size="size-11" />
              <p className="min-w-0 flex-1 font-medium text-zinc-900">{pro.name}</p>
              <ChevronRight className="size-5 shrink-0 text-zinc-400" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

// ─── 3. Day and time ─────────────────────────────────────

type DateTimeStepProps = {
  data: PublicPage
  service: PublicService
  professionalId: string | null
  /** Selected day (or the first open day) */
  day: string | null
  onPickDay: (day: string) => void
  onPickTime: (day: string, time: string) => void
}

function DateTimeStep({ data, service, professionalId, day, onPickDay, onPickTime }: DateTimeStepProps) {
  const days = daysBetween(data.bookingWindow.firstDay, data.bookingWindow.lastDay)
  const isOpen = (d: string) => data.businessHours[weekdayOfDay(d)].open

  if (!day) {
    return (
      <p className="rounded-2xl bg-white p-5 text-center text-zinc-600 ring-1 ring-zinc-200">
        Nenhum dia disponível para agendamento no momento.
      </p>
    )
  }

  return (
    <>
      <Summary data={data} service={service} professionalId={professionalId} />

      {/* Days: horizontal strip */}
      <div className="-mx-5 mt-5 overflow-x-auto px-5 pb-2" role="radiogroup" aria-label="Dia">
        <div className="flex gap-2">
          {days.map((d, i) => {
            const { weekday, day: number, month } = dayParts(d)
            const open = isOpen(d)
            const selected = d === day
            const showMonth = i === 0 || number === 1
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={formatDayLong(d) + (open ? '' : ' (fechado)')}
                disabled={!open}
                onClick={() => onPickDay(d)}
                className={`flex h-20 w-14 shrink-0 flex-col items-center justify-center rounded-2xl text-sm transition ${
                  selected
                    ? 'bg-zinc-900 text-white'
                    : open
                      ? 'bg-white text-zinc-900 ring-1 ring-zinc-200 hover:ring-zinc-400'
                      : 'bg-transparent text-zinc-300 ring-1 ring-zinc-100'
                }`}
              >
                <span className="text-xs capitalize">{weekday}</span>
                <span className="text-lg font-semibold">{number}</span>
                <span className={`text-xs ${showMonth ? '' : 'invisible'}`}>{month}</span>
              </button>
            )
          })}
        </div>
      </div>

      <h2 className="mt-5 mb-3 font-semibold text-zinc-900 first-letter:uppercase">{formatDayLong(day)}</h2>
      <TimeGrid
        slug={data.establishment.slug}
        serviceId={service.id}
        professionalId={professionalId}
        day={day}
        onPick={(t) => onPickTime(day, t)}
      />
    </>
  )
}

type TimeGridProps = {
  slug: string
  serviceId: string
  professionalId: string | null
  day: string
  onPick: (time: string) => void
}

function TimeGrid({ slug, serviceId, professionalId, day, onPick }: TimeGridProps) {
  const { data, isPending, error, refetch } = useFreeTimes({ slug, serviceId, professionalId, date: day })

  if (isPending) return <LoadingBlock />
  if (error) return <ErrorBlock error={error} onRetry={refetch} />

  if (data.times.length === 0) {
    return (
      <p className="rounded-2xl bg-white p-5 text-center text-zinc-600 ring-1 ring-zinc-200">
        Nenhum horário livre neste dia. Tente outro dia.
      </p>
    )
  }

  const groups = [
    { label: 'Manhã', times: data.times.filter((t) => t < '12:00') },
    { label: 'Tarde', times: data.times.filter((t) => t >= '12:00' && t < '18:00') },
    { label: 'Noite', times: data.times.filter((t) => t >= '18:00') },
  ].filter((g) => g.times.length > 0)

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section key={group.label}>
          <h3 className="mb-2 text-sm font-medium text-zinc-500">{group.label}</h3>
          <div className="grid grid-cols-4 gap-2">
            {group.times.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onPick(t)}
                className="h-11 rounded-xl bg-white text-sm font-semibold text-zinc-900 ring-1 ring-zinc-200 hover:ring-zinc-900"
              >
                {t}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

// ─── 4. Confirm ──────────────────────────────────────────

function proName(data: PublicPage, professionalId: string | null) {
  if (!professionalId) return 'Qualquer profissional disponível'
  return data.professionals.find((p) => p.id === professionalId)?.name ?? ''
}

/** Short summary of what was chosen so far. */
function Summary({ data, service, professionalId }: { data: PublicPage; service: PublicService; professionalId: string | null }) {
  return (
    <p className="text-sm text-zinc-600">
      {service.name} · {formatDuration(service.durationMinutes)} · {proName(data, professionalId)}
    </p>
  )
}

type ConfirmStepProps = {
  data: PublicPage
  service: PublicService
  professionalId: string | null
  day: string
  time: string
  onBooked: (appointment: BookedAppointment) => void
  onPickAnotherTime: () => void
}

function ConfirmStep({ data, service, professionalId, day, time, onBooked, onPickAnotherTime }: ConfirmStepProps) {
  const { user, logout } = useAuth()
  const book = useBookAppointment()
  const location = useLocation()
  // The client's plan covers it? Then the plan is used automatically
  const { data: coverageData } = useCoverage({ serviceId: service.id, date: day, time }, user?.role === 'CLIENT')
  const plan = coverageData?.coverage?.planName ?? null
  const [error, setError] = useState<{ message: string; timeTaken: boolean } | null>(null)

  // After logging in (or signing up), come back to this exact screen
  const voltar = encodeURIComponent(location.pathname + location.search)

  async function confirm() {
    setError(null)
    try {
      const { appointment } = await book.mutateAsync({ serviceId: service.id, professionalId, date: day, time })
      onBooked(appointment)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return // logged out: shows "Entrar para confirmar"
      setError({
        message: err instanceof ApiError ? err.message : 'Não foi possível agendar. Tente novamente.',
        timeTaken: err instanceof ApiError && err.status === 409,
      })
    }
  }

  const e = data.establishment
  const rows: [string, string][] = [
    ['Serviço', service.name],
    ['Profissional', proName(data, professionalId)],
    ['Dia', formatDayLong(day)],
    ['Horário', `${time} (${formatDuration(service.durationMinutes)})`],
    ['Valor', plan ? 'Coberto pelo seu plano' : formatPrice(service.priceCents)],
  ]
  if (e.address) rows.push(['Local', [e.address, e.city].filter(Boolean).join(', ')])

  return (
    <>
      <dl className="divide-y divide-zinc-100 rounded-2xl bg-white px-5 ring-1 ring-zinc-200">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-3">
            <dt className="text-sm text-zinc-500">{label}</dt>
            <dd className="text-right text-sm font-medium text-zinc-900 first-letter:uppercase">{value}</dd>
          </div>
        ))}
      </dl>
      {plan ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Coberto pelo seu plano <span className="font-semibold">{plan}</span>: conta um uso do mês e você não paga
            nada no local.
          </span>
        </p>
      ) : (
        <p className="mt-3 text-sm text-zinc-500">O pagamento é feito no local.</p>
      )}

      <div className="mt-6 space-y-3">
        {error && (
          <>
            <FormAlert message={error.message} />
            {error.timeTaken && (
              <Button variant="secondary" onClick={onPickAnotherTime}>
                Escolher outro horário
              </Button>
            )}
          </>
        )}

        {!user ? (
          <>
            <Link
              to={`/entrar?voltar=${voltar}`}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-zinc-900 text-base font-semibold text-white hover:bg-zinc-800"
            >
              Entrar para confirmar
            </Link>
            <p className="text-center text-sm text-zinc-600">
              Ainda não tem conta?{' '}
              <Link to={`/cadastro?voltar=${voltar}`} className="font-semibold text-zinc-900 underline">
                Criar conta
              </Link>
            </p>
          </>
        ) : user.role !== 'CLIENT' ? (
          <>
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Você está logado como dono de um estabelecimento. Para agendar, entre com uma conta de cliente.
            </p>
            <Button variant="secondary" onClick={() => logout()}>
              Sair desta conta
            </Button>
          </>
        ) : (
          !error?.timeTaken && (
            <Button onClick={confirm} loading={book.isPending}>
              Confirmar agendamento
            </Button>
          )
        )}
      </div>
    </>
  )
}

// ─── Done ────────────────────────────────────────────────

type SuccessProps = { data: PublicPage; appointment: BookedAppointment; day: string; time: string }

function Success({ data, appointment, day, time }: SuccessProps) {
  return (
    <div className="flex flex-col items-center pt-12 text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-emerald-100">
        <CalendarCheck className="size-8 text-emerald-700" aria-hidden />
      </div>
      <h1 className="mt-4 text-2xl font-semibold text-zinc-900">Agendado!</h1>
      <p className="mt-2 text-zinc-700">
        {appointment.service.name} com {appointment.professional.name}
      </p>
      <p className="font-semibold text-zinc-900 first-letter:uppercase">
        {formatDayLong(day)}, às {time}
      </p>
      <p className="mt-1 text-sm text-zinc-500">{data.establishment.name}</p>
      {appointment.subscription && (
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-800">
          <BadgeCheck className="size-4" aria-hidden />
          Coberto pelo plano {appointment.subscription.plan.name}
        </p>
      )}

      <div className="mt-8 w-full space-y-3">
        <AddToCalendarButton
          className="h-12 w-full text-base"
          calendarPath={appointment.calendarPath}
          event={{
            startsAt: appointment.startsAt,
            endsAt: appointment.endsAt,
            serviceName: appointment.service.name,
            professionalName: appointment.professional.name,
            establishment: data.establishment,
          }}
        />
        <Link
          to="/agendamentos"
          className="flex h-12 w-full items-center justify-center rounded-xl bg-zinc-900 text-base font-semibold text-white hover:bg-zinc-800"
        >
          Ver meus agendamentos
        </Link>
        <Link
          to={`/${data.establishment.slug}`}
          className="flex h-12 w-full items-center justify-center rounded-xl border border-zinc-300 bg-white text-base font-semibold text-zinc-900 hover:bg-zinc-50"
        >
          Voltar para {data.establishment.name}
        </Link>
      </div>
    </div>
  )
}
