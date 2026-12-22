import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, BadgeCheck, CalendarCheck, Check, ChevronLeft, ChevronRight, Plus, Users } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { authLink } from '../auth/redirect'
import { AddToCalendarButton } from '../client/AddToCalendarButton'
import { fullAddress } from '../lib/address'
import { CpfForm } from '../client/CpfForm'
import { Avatar } from '../components/Avatar'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { PlanBadge, PlanNote, PlanPrice } from '../components/PlanPrice'
import { ErrorBlock, LoadingBlock } from '../components/QueryState'
import { ApiError } from '../lib/api'
import { dayParts, daysBetween, formatDayLong, formatDuration, formatPrice, weekdayOfDay } from '../lib/format'
import { joinServiceNames, MAX_SERVICES_PER_BOOKING, namesOf, totalDuration } from '../lib/services'
import { estimatedCents, usePlanPrices, type PlanPrice as PlanPriceInfo } from '../client/plan-prices'
import {
  freeTimesQuery,
  useBookAppointment,
  useCoverage,
  useFreeTimes,
  usePublicPage,
  type BookedAppointment,
  type PublicPage,
  type PublicService,
} from './api'
import { NotFoundPage } from './EstablishmentPage'
import { FictionalNotice } from './FictionalNotice'
import { NOBODY_DOES_ALL, planServiceChange, professionalsForAll, TIME_NO_LONGER_FITS, TIME_TAKEN } from './service-change'

// Booking flow: serviços (up to 4) -> profissional -> dia e horário -> confirmar.
// Each choice is saved in the address (?servicos=&profissional=&dia=&hora=),
// so after logging in the client comes back to the exact same step.
// "?servico=" only pre-checks services on the first step (e.g. "Agendar" on the
// business's page), without moving on.
// "?editar=servicos" on the confirmation: "+ Adicionar outro serviço" (change
// the services keeping professional, day and time when they still work).

/** "profissional=qualquer" in the address = "qualquer um" */
const ANY = 'qualquer'

export function BookingPage() {
  const { slug = '' } = useParams()
  const { data, isPending, error, refetch } = usePublicPage(slug)

  return (
    <div className="min-h-dvh bg-page">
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
        ) : data.establishment.fictional ? (
          // A fictional business of the search: nobody books there
          <div className="pt-6">
            <FictionalNotice />
          </div>
        ) : (
          <BookingFlow data={data} />
        )}
      </main>
    </div>
  )
}

type Changes = Partial<Record<'servico' | 'servicos' | 'profissional' | 'dia' | 'hora' | 'editar', string | null>>

/**
 * The services in the address ("a,b"), in the business's list order. One that
 * is no longer offered (deactivated, e.g. in "Agendar novamente") is left out.
 */
function servicesFrom(data: PublicPage, value: string | null): PublicService[] {
  if (!value) return []
  const ids = new Set(value.split(','))
  return data.services.filter((s) => ids.has(s.id)).slice(0, MAX_SERVICES_PER_BOOKING)
}

/** What was chosen on the first step, with the totals. */
export type Choice = {
  services: PublicService[]
  /** Sum of the durations, the cleanup counting only on the last service */
  durationMinutes: number
  priceCents: number
  /** Total with the services of the client's plan at R$ 0,00 (estimate, before picking the day) */
  estimatedCents: number
}

type PlanPriceOf = (serviceId: string) => PlanPriceInfo | null

function choiceOf(services: PublicService[], planPriceOf: PlanPriceOf): Choice {
  return {
    services,
    durationMinutes: totalDuration(services),
    priceCents: services.reduce((sum, s) => sum + s.priceCents, 0),
    estimatedCents: services.reduce((sum, s) => sum + estimatedCents(s.priceCents, planPriceOf(s.id)), 0),
  }
}

/** "R$ 70,00", or "~~R$ 70,00~~ R$ 20,00" when the plan covers part of it. */
function TotalPrice({ choice, className = '' }: { choice: Choice; className?: string }) {
  if (choice.estimatedCents === choice.priceCents) return <span className={className}>{formatPrice(choice.priceCents)}</span>
  return (
    <span className={`inline-flex items-baseline gap-1.5 ${className}`}>
      <s className="text-sm font-normal text-ink-subtle">{formatPrice(choice.priceCents)}</s>
      <span>{formatPrice(choice.estimatedCents)}</span>
    </span>
  )
}

function BookingFlow({ data }: { data: PublicPage }) {
  const [params, setParams] = useSearchParams()
  const [booked, setBooked] = useState<{ appointment: BookedAppointment; day: string; time: string } | null>(null)
  // Warning shown on the step the client was sent to (e.g. "Esse horário não comporta mais...").
  // Tied to that address: going to another step (or back) hides it.
  const [notice, setNotice] = useState<{ text: string; search: string } | null>(null)
  const { firstDay, lastDay } = data.bookingWindow
  const slug = data.establishment.slug

  /** Changes the choices in the address. "replace" doesn't create a new "back" step. */
  function update(changes: Changes, replace = false, noticeText?: string) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setNotice(noticeText ? { text: noticeText, search: next.toString() } : null)
    setParams(next, { replace })
  }
  const shownNotice = notice?.search === params.toString() ? notice.text : null

  // Logged-in client with a plan here: its services at R$ 0,00 (estimate for the current period)
  const planPriceOf = usePlanPrices(slug)

  // ─── Read the choices from the address (ignoring invalid ones) ───
  const chosen = servicesFrom(data, params.get('servicos'))
  const choice = choiceOf(chosen, planPriceOf)
  const eligible = professionalsForAll(chosen)
  const onlyOne = eligible.length === 1 ? eligible[0] : null
  const proParam = params.get('profissional')

  /** undefined = not chosen yet; null = "qualquer um" */
  let professionalId: string | null | undefined
  if (eligible.length > 0) {
    if (onlyOne) professionalId = onlyOne // only one person does it all: no need to ask
    else if (proParam === ANY) professionalId = null
    else if (proParam && eligible.includes(proParam)) professionalId = proParam
  }

  const isOpen = (day: string) => data.businessHours[weekdayOfDay(day)].open
  const dayParam = params.get('dia')
  const day = dayParam && dayParam >= firstDay && dayParam <= lastDay && isOpen(dayParam) ? dayParam : null
  const time = day && /^\d{2}:\d{2}$/.test(params.get('hora') ?? '') ? params.get('hora') : null

  /** Back to the first step, keeping the services checked. */
  const backToServices = () =>
    update({ servicos: null, servico: chosen.map((s) => s.id).join(','), profissional: null, dia: null, hora: null })

  // ─── Which step to show ───
  if (booked) {
    return <Success data={data} {...booked} />
  }

  if (chosen.length === 0) {
    const prechecked = servicesFrom(data, params.get('servico')).map((s) => s.id)
    return (
      <Step title="Escolha os serviços" back={{ to: `/${slug}` }} name={data.establishment.name}>
        <ServiceStep
          services={data.services}
          planPriceOf={planPriceOf}
          initial={prechecked}
          onContinue={(ids) => update({ servicos: ids.join(','), servico: null, profissional: null, dia: null, hora: null })}
        />
      </Step>
    )
  }

  if (professionalId === undefined) {
    return (
      <Step title="Com quem?" back={{ onClick: backToServices }} name={data.establishment.name} notice={shownNotice}>
        <ProfessionalStep
          data={data}
          choice={choice}
          eligibleIds={eligible}
          // Keeps the day when there is one (came from changing the services on the confirmation)
          onPick={(id) => update({ profissional: id ?? ANY, hora: null })}
          onChangeServices={backToServices}
        />
      </Step>
    )
  }

  if (!day || !time) {
    // Back: to the professional choice, or to the services if there was nothing to choose
    const back = onlyOne ? backToServices : () => update({ profissional: null, dia: null, hora: null })

    return (
      <Step title="Escolha o dia e o horário" back={{ onClick: back }} name={data.establishment.name} notice={shownNotice}>
        <DateTimeStep
          data={data}
          choice={choice}
          professionalId={professionalId}
          day={day ?? daysBetween(firstDay, lastDay).find(isOpen) ?? null}
          onPickDay={(d) => update({ dia: d, hora: null }, true)}
          onPickTime={(d, t) => update({ dia: d, hora: t })}
        />
      </Step>
    )
  }

  if (params.get('editar') === 'servicos') {
    return (
      <Step title="Serviços do agendamento" back={{ onClick: () => update({ editar: null }, true) }} name={data.establishment.name}>
        <EditServicesStep
          data={data}
          choice={choice}
          planPriceOf={planPriceOf}
          professionalId={professionalId}
          day={day}
          time={time}
          onChange={update}
        />
      </Step>
    )
  }

  return (
    <Step title="Confirme seu agendamento" back={{ onClick: () => update({ hora: null }) }} name={data.establishment.name}>
      <ConfirmStep
        data={data}
        choice={choice}
        professionalId={professionalId}
        day={day}
        time={time}
        onBooked={(appointment) => {
          setBooked({ appointment, day, time })
          // Clean address: reloading the page doesn't try to book the same time again
          setParams({}, { replace: true })
        }}
        // Taken in the meantime (e.g. while the client was logging in): pick another time, same day and professional
        onTimeTaken={() => update({ hora: null }, true, TIME_TAKEN)}
        onAddService={() => update({ editar: 'servicos' })}
      />
    </Step>
  )
}

// ─── Layout of each step ─────────────────────────────────

type StepProps = {
  title: string
  name: string
  back: { to: string } | { onClick: () => void }
  /** Warning at the top (why the client was sent to this step) */
  notice?: string | null
  children: ReactNode
}

function Step({ title, name, back, notice, children }: StepProps) {
  const backClass =
    '-ml-2 mb-2 inline-flex items-center gap-1 rounded-lg py-1 pr-2 text-sm font-medium text-ink-muted hover:text-ink'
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
        <p className="text-sm text-ink-faint">{name}</p>
        <h1 className="text-2xl font-semibold text-ink">{title}</h1>
      </header>
      {notice && (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn ring-1 ring-warn-line">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {notice}
        </p>
      )}
      {children}
    </>
  )
}

const listClass = 'divide-y divide-line-soft overflow-hidden rounded-2xl bg-card ring-1 ring-line'
const rowClass = 'flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-soft'

// ─── 1. Services ─────────────────────────────────────────

type ServiceStepProps = {
  services: PublicService[]
  planPriceOf: PlanPriceOf
  /** Already checked (e.g. "Agendar" on a service of the business's page) */
  initial: string[]
  onContinue: (ids: string[]) => void
  /** Changing the services of a booking: at least one stays checked */
  keepOne?: boolean
  continueLabel?: string
  /** Checking something before moving on */
  busy?: boolean
  error?: string | null
}

function ServiceStep({
  services,
  planPriceOf,
  initial,
  onContinue,
  keepOne = false,
  continueLabel = 'Continuar',
  busy = false,
  error = null,
}: ServiceStepProps) {
  const { user } = useAuth()
  const [picked, setPicked] = useState<string[]>(initial)
  const choice = choiceOf(services.filter((s) => picked.includes(s.id)), planPriceOf)
  const full = picked.length >= MAX_SERVICES_PER_BOOKING

  if (services.length === 0) {
    return (
      <p className="rounded-2xl bg-card p-5 text-center text-ink-muted ring-1 ring-line">
        Este estabelecimento ainda não abriu a agenda online.
      </p>
    )
  }

  const toggle = (id: string) =>
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))

  // Above the client's bottom menu, when it's there
  const barBottom = user?.role === 'CLIENT' ? 'bottom-[calc(4rem+env(safe-area-inset-bottom))]' : 'bottom-0'

  return (
    <>
      <p className="mb-3 text-sm text-ink-muted">Marque até {MAX_SERVICES_PER_BOOKING} serviços para fazer no mesmo horário.</p>
      <ul className={listClass}>
        {services.map((service) => {
          const checked = picked.includes(service.id)
          const disabled = (full && !checked) || (keepOne && checked && picked.length === 1)
          const plan = planPriceOf(service.id)
          return (
            <li key={service.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={checked}
                disabled={disabled}
                onClick={() => toggle(service.id)}
                className={`${rowClass} disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-card`}
              >
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-md border-2 transition ${
                    checked ? 'border-accent bg-accent text-on-accent' : 'border-line-strong bg-card'
                  }`}
                  aria-hidden
                >
                  {checked && <Check className="size-4" strokeWidth={3} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{service.name}</p>
                  {service.description && <p className="text-sm text-ink-faint">{service.description}</p>}
                  <p className="mt-0.5 text-sm text-ink-muted">{formatDuration(service.durationMinutes)}</p>
                  {plan && (
                    <div className="mt-1">
                      <PlanNote plan={plan} />
                    </div>
                  )}
                </div>
                <PlanPrice
                  cents={service.priceCents}
                  covered={plan?.limitReached === null}
                  className="shrink-0 font-semibold text-ink"
                />
              </button>
            </li>
          )
        })}
      </ul>
      {full && (
        <p className="mt-3 text-sm text-ink-faint">
          Você já marcou {MAX_SERVICES_PER_BOOKING} serviços, o máximo por agendamento.
        </p>
      )}

      {/* Summary + "Continuar", always in sight */}
      {choice.services.length > 0 && (
        <div className={`sticky ${barBottom} -mx-5 mt-4 border-t border-line bg-page/95 px-5 pt-3 pb-4 backdrop-blur`}>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <p className="text-sm text-ink-muted">
              {choice.services.length} {choice.services.length === 1 ? 'serviço' : 'serviços'} ·{' '}
              {formatDuration(choice.durationMinutes)}
            </p>
            <TotalPrice choice={choice} className="text-lg font-semibold text-ink" />
          </div>
          {error && (
            <div className="mb-3">
              <FormAlert message={error} />
            </div>
          )}
          <Button onClick={() => onContinue(choice.services.map((s) => s.id))} loading={busy}>
            {continueLabel}
          </Button>
        </div>
      )}
    </>
  )
}

// ─── 2. Professional ─────────────────────────────────────

type ProfessionalStepProps = {
  data: PublicPage
  choice: Choice
  /** Who does ALL the chosen services */
  eligibleIds: string[]
  onPick: (id: string | null) => void
  onChangeServices: () => void
}

function ProfessionalStep({ data, choice, eligibleIds, onPick, onChangeServices }: ProfessionalStepProps) {
  const professionals = data.professionals.filter((p) => eligibleIds.includes(p.id))
  const summary = (
    <p className="mb-3 text-sm text-ink-muted">
      {namesOf(choice.services)} · {formatDuration(choice.durationMinutes)} ·{' '}
      <TotalPrice choice={choice} />
    </p>
  )

  if (professionals.length === 0) {
    return (
      <>
        {summary}
        <div className="rounded-2xl bg-warn-soft p-5 text-warn ring-1 ring-warn-line">
          <p className="flex items-start gap-2 font-medium">
            <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden />
            Nenhum profissional faz todos esses serviços juntos.
          </p>
          <p className="mt-1 text-sm">Tire algum serviço para ver quem pode atender.</p>
        </div>
        <div className="mt-4">
          <Button variant="secondary" onClick={onChangeServices}>
            Mudar os serviços
          </Button>
        </div>
      </>
    )
  }

  return (
    <>
      {summary}
      {choice.services.length > 1 && (
        <p className="mb-3 text-sm text-ink-faint">Aparecem só os profissionais que fazem todos os serviços escolhidos.</p>
      )}
      <ul className={listClass}>
        <li>
          <button type="button" onClick={() => onPick(null)} className={rowClass}>
            <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
              <Users className="size-5" aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink">Qualquer um</p>
              <p className="text-sm text-ink-faint">Mostra mais horários livres</p>
            </div>
            <ChevronRight className="size-5 shrink-0 text-ink-subtle" aria-hidden />
          </button>
        </li>
        {professionals.map((pro) => (
          <li key={pro.id}>
            <button type="button" onClick={() => onPick(pro.id)} className={rowClass}>
              <Avatar name={pro.name} url={pro.avatarUrl} size="size-11" />
              <p className="min-w-0 flex-1 font-medium text-ink">{pro.name}</p>
              <ChevronRight className="size-5 shrink-0 text-ink-subtle" aria-hidden />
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
  choice: Choice
  professionalId: string | null
  /** Selected day (or the first open day) */
  day: string | null
  onPickDay: (day: string) => void
  onPickTime: (day: string, time: string) => void
}

function DateTimeStep({ data, choice, professionalId, day, onPickDay, onPickTime }: DateTimeStepProps) {
  const days = daysBetween(data.bookingWindow.firstDay, data.bookingWindow.lastDay)
  const isOpen = (d: string) => data.businessHours[weekdayOfDay(d)].open

  if (!day) {
    return (
      <p className="rounded-2xl bg-card p-5 text-center text-ink-muted ring-1 ring-line">
        Nenhum dia disponível para agendamento no momento.
      </p>
    )
  }

  return (
    <>
      <Summary data={data} choice={choice} professionalId={professionalId} />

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
                    ? 'bg-accent text-on-accent'
                    : open
                      ? 'bg-card text-ink ring-1 ring-line hover:ring-line-hover'
                      : 'bg-transparent text-ink-ghost ring-1 ring-line-soft'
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

      <h2 className="mt-5 mb-3 font-semibold text-ink first-letter:uppercase">{formatDayLong(day)}</h2>
      <TimeGrid
        slug={data.establishment.slug}
        serviceIds={choice.services.map((s) => s.id)}
        professionalId={professionalId}
        day={day}
        onPick={(t) => onPickTime(day, t)}
      />
    </>
  )
}

type TimeGridProps = {
  slug: string
  serviceIds: string[]
  professionalId: string | null
  day: string
  onPick: (time: string) => void
}

function TimeGrid({ slug, serviceIds, professionalId, day, onPick }: TimeGridProps) {
  const { data, isPending, error, refetch } = useFreeTimes({ slug, serviceIds, professionalId, date: day })

  if (isPending) return <LoadingBlock />
  if (error) return <ErrorBlock error={error} onRetry={refetch} />

  if (data.times.length === 0) {
    return (
      <p className="rounded-2xl bg-card p-5 text-center text-ink-muted ring-1 ring-line">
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
          <h3 className="mb-2 text-sm font-medium text-ink-faint">{group.label}</h3>
          <div className="grid grid-cols-4 gap-2">
            {group.times.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onPick(t)}
                className="h-11 rounded-xl bg-card text-sm font-semibold text-ink ring-1 ring-line hover:ring-accent"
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

type EditServicesStepProps = {
  data: PublicPage
  choice: Choice
  planPriceOf: PlanPriceOf
  professionalId: string | null
  day: string
  time: string
  onChange: (changes: Changes, replace?: boolean, notice?: string) => void
}

/**
 * "+ Adicionar outro serviço": the list with the chosen services checked.
 * Then back to the confirmation if professional and time still work; if not,
 * to the step that needs a new choice (keeping the rest).
 */
function EditServicesStep({ data, choice, planPriceOf, professionalId, day, time, onChange }: EditServicesStepProps) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function apply(pickedIds: string[]) {
    setError(null)
    const change = planServiceChange({
      services: data.services,
      professionals: data.professionals,
      currentIds: choice.services.map((s) => s.id),
      pickedIds,
      professionalId,
    })

    // "replace": the list doesn't stay in the history ("back" goes to the confirmation before)
    switch (change.kind) {
      case 'same':
        return onChange({ editar: null }, true)
      case 'nobody':
        return setError(NOBODY_DOES_ALL)
      case 'professional-out':
        return onChange({ servicos: change.serviceIds.join(','), profissional: null, hora: null, editar: null }, true, change.notice)
    }

    // Same professional: is the time still free with the new total duration?
    setBusy(true)
    try {
      const { times } = await queryClient.fetchQuery({
        ...freeTimesQuery({ slug: data.establishment.slug, serviceIds: change.serviceIds, professionalId, date: day }),
        staleTime: 0,
      })
      // Explicit professional: if the flow had picked the only one who did it all, keep that person
      const changes: Changes = { servicos: change.serviceIds.join(','), profissional: professionalId ?? ANY, editar: null }
      if (times.includes(time)) onChange(changes, true)
      else onChange({ ...changes, hora: null }, true, TIME_NO_LONGER_FITS)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível conferir o horário. Tente novamente.')
      setBusy(false)
    }
  }

  return (
    <ServiceStep
      services={data.services}
      planPriceOf={planPriceOf}
      initial={choice.services.map((s) => s.id)}
      onContinue={apply}
      keepOne
      continueLabel="Confirmar serviços"
      busy={busy}
      error={error}
    />
  )
}

function proName(data: PublicPage, professionalId: string | null) {
  if (!professionalId) return 'Qualquer profissional disponível'
  return data.professionals.find((p) => p.id === professionalId)?.name ?? ''
}

/** Short summary of what was chosen so far. */
function Summary({ data, choice, professionalId }: { data: PublicPage; choice: Choice; professionalId: string | null }) {
  return (
    <p className="text-sm text-ink-muted">
      {namesOf(choice.services)} · {formatDuration(choice.durationMinutes)} · {proName(data, professionalId)}
    </p>
  )
}

type ConfirmStepProps = {
  data: PublicPage
  choice: Choice
  professionalId: string | null
  day: string
  time: string
  onBooked: (appointment: BookedAppointment) => void
  /** The chosen time isn't free anymore */
  onTimeTaken: () => void
  onAddService: () => void
}

function ConfirmStep({ data, choice, professionalId, day, time, onBooked, onTimeTaken, onAddService }: ConfirmStepProps) {
  const { user, logout } = useAuth()
  const book = useBookAppointment()
  const location = useLocation()
  const serviceIds = choice.services.map((s) => s.id)
  // Which services the client's plan covers on this day (used automatically, one use each)
  const { data: coverageData } = useCoverage({ serviceIds, date: day, time }, user?.role === 'CLIENT')
  const coverageOf = (id: string) => coverageData?.services.find((c) => c.serviceId === id)
  const planOf = (id: string) => coverageOf(id)?.planName ?? null
  const [error, setError] = useState<string | null>(null)
  // Account from before the CPF existed: asked here before "Confirmar agendamento"
  // (also when the API says so, e.g. data on the phone was old)
  const [apiAskedCpf, setApiAskedCpf] = useState(false)
  const needsCpf = user?.role === 'CLIENT' && (!user.cpfMasked || apiAskedCpf)

  const covered = choice.services.filter((s) => planOf(s.id))
  const payAtPlace = choice.priceCents - covered.reduce((sum, s) => sum + s.priceCents, 0)
  const planNames = [...new Set(covered.map((s) => planOf(s.id)!))]

  // After logging in (or signing up), come back to this exact screen
  const back = location.pathname + location.search

  // Is the time still free? Checked when the screen opens (e.g. back from logging in,
  // someone else may have booked it meanwhile). Not after booking: then it's ours.
  const booking = book.isPending || book.isSuccess
  const { data: freeNow } = useQuery({
    ...freeTimesQuery({ slug: data.establishment.slug, serviceIds, professionalId, date: day }),
    staleTime: 0,
    enabled: !booking,
  })
  const timeTaken = Boolean(freeNow && !freeNow.times.includes(time))
  useEffect(() => {
    if (timeTaken && !booking) onTimeTaken()
  }, [timeTaken, booking, onTimeTaken])

  async function confirm() {
    setError(null)
    try {
      const { appointment } = await book.mutateAsync({ serviceIds, professionalId, date: day, time })
      onBooked(appointment)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return // logged out: shows "Entrar para confirmar"
      if (err instanceof ApiError && err.fieldErrors.cpf) {
        setApiAskedCpf(true)
        return
      }
      if (err instanceof ApiError && err.status === 409) {
        onTimeTaken() // taken at the last moment
        return
      }
      setError(err instanceof ApiError ? err.message : 'Não foi possível agendar. Tente novamente.')
    }
  }

  const e = data.establishment
  const rows: [string, string][] = [
    ['Profissional', proName(data, professionalId)],
    ['Dia', formatDayLong(day)],
    ['Horário', `${time} (${formatDuration(choice.durationMinutes)})`],
  ]
  const place = fullAddress(e)
  if (place) rows.push(['Local', place])

  return (
    <>
      {/* Each service, with what the plan covers */}
      <ul className="divide-y divide-line-soft rounded-2xl bg-card px-5 ring-1 ring-line">
        {choice.services.map((service) => {
          const plan = planOf(service.id)
          const limit = coverageOf(service.id)?.limitReached ?? null
          return (
            <li key={service.id} className="flex items-start justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{service.name}</p>
                <p className="text-sm text-ink-faint">{formatDuration(service.durationMinutes)}</p>
                {plan ? (
                  <div className="mt-1">
                    <PlanBadge planName={plan} />
                  </div>
                ) : (
                  limit && (
                    // The plan's limit for the chosen day was already used: normal price
                    <div className="mt-1">
                      <PlanNote plan={{ planName: '', limitReached: limit }} />
                    </div>
                  )
                )}
              </div>
              <PlanPrice cents={service.priceCents} covered={!!plan} className="shrink-0 text-sm font-medium text-ink" />
            </li>
          )
        })}
        {choice.services.length < MAX_SERVICES_PER_BOOKING && (
          <li className="py-1">
            <button
              type="button"
              onClick={onAddService}
              className="-mx-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-semibold text-ink hover:bg-soft"
            >
              <Plus className="size-4" aria-hidden />
              Adicionar outro serviço
            </button>
          </li>
        )}
        <li className="flex items-baseline justify-between gap-4 py-3">
          <span className="text-sm font-semibold text-ink">
            {covered.length > 0 ? 'A pagar no local' : 'Total'}
          </span>
          <span className="text-base font-semibold text-ink">{formatPrice(payAtPlace)}</span>
        </li>
      </ul>

      <dl className="mt-3 divide-y divide-line-soft rounded-2xl bg-card px-5 ring-1 ring-line">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-3">
            <dt className="text-sm text-ink-faint">{label}</dt>
            <dd className="text-right text-sm font-medium text-ink first-letter:uppercase">{value}</dd>
          </div>
        ))}
      </dl>

      {covered.length > 0 ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-ok-soft px-4 py-3 text-sm text-ok">
          <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {covered.length === choice.services.length
              ? choice.services.length === 1
                ? 'Coberto pelo seu plano'
                : 'Todos cobertos pelo seu plano'
              : `${joinServiceNames(covered.map((s) => s.name))} ${covered.length === 1 ? 'é coberto' : 'são cobertos'} pelo seu plano`}{' '}
            <span className="font-semibold">{planNames.join(', ')}</span>:{' '}
            {covered.length === 1 ? 'conta um uso do plano' : 'conta um uso de cada'} e você não paga{' '}
            {covered.length === 1 ? 'esse serviço' : 'esses serviços'} no local.
            {payAtPlace > 0 && ` O restante (${formatPrice(payAtPlace)}) é pago no local.`}
          </span>
        </p>
      ) : (
        <p className="mt-3 text-sm text-ink-faint">O pagamento é feito no local.</p>
      )}

      <div className="mt-6 space-y-3">
        <FormAlert message={error} />

        {!user ? (
          <>
            <Link
              to={authLink('/entrar', back)}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-accent text-base font-semibold text-on-accent hover:bg-accent-hover"
            >
              Entrar para confirmar
            </Link>
            <p className="text-center text-sm text-ink-muted">
              Ainda não tem conta?{' '}
              <Link to={authLink('/cadastro', back)} className="font-semibold text-ink underline">
                Criar conta
              </Link>
            </p>
          </>
        ) : user.role !== 'CLIENT' ? (
          <>
            <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
              Você está logado como dono de um estabelecimento. Para agendar, entre com uma conta de cliente.
            </p>
            <Button variant="secondary" onClick={() => logout()}>
              Sair desta conta
            </Button>
          </>
        ) : needsCpf ? (
          <section className="rounded-2xl bg-card p-5 ring-1 ring-line">
            <h2 className="font-semibold text-ink">Informe seu CPF para agendar</h2>
            <p className="mt-1 mb-4 text-sm text-ink-muted">Falta só isso para completar seu cadastro.</p>
            <CpfForm submitLabel="Salvar CPF" onSaved={() => setApiAskedCpf(false)} />
          </section>
        ) : (
          <Button onClick={confirm} loading={book.isPending}>
            Confirmar agendamento
          </Button>
        )}
      </div>
    </>
  )
}

// ─── Done ────────────────────────────────────────────────

type SuccessProps = { data: PublicPage; appointment: BookedAppointment; day: string; time: string }

function Success({ data, appointment, day, time }: SuccessProps) {
  const covered = appointment.services.filter((s) => s.planName)
  return (
    <div className="flex flex-col items-center pt-12 text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-ok-soft">
        <CalendarCheck className="size-8 text-ok" aria-hidden />
      </div>
      <h1 className="mt-4 text-2xl font-semibold text-ink">Agendado!</h1>
      <p className="mt-2 text-ink-soft">
        {namesOf(appointment.services)} com {appointment.professional.name}
      </p>
      <p className="font-semibold text-ink first-letter:uppercase">
        {formatDayLong(day)}, às {time}
      </p>
      <p className="mt-1 text-sm text-ink-faint">{data.establishment.name}</p>
      {covered.length > 0 && (
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-ok-soft px-3 py-1 text-sm font-medium text-ok">
          <BadgeCheck className="size-4 shrink-0" aria-hidden />
          {covered.length === appointment.services.length
            ? `Coberto pelo plano ${covered[0].planName}`
            : `${namesOf(covered)} pelo plano ${covered[0].planName}`}
        </p>
      )}
      <p className="mt-2 text-sm text-ink-muted">
        {appointment.payAtPlaceCents > 0
          ? `A pagar no local: ${formatPrice(appointment.payAtPlaceCents)}`
          : 'Nada a pagar no local'}
      </p>

      <div className="mt-8 w-full space-y-3">
        <AddToCalendarButton
          className="h-12 w-full text-base"
          calendarPath={appointment.calendarPath}
          event={{
            startsAt: appointment.startsAt,
            endsAt: appointment.endsAt,
            serviceNames: appointment.services.map((s) => s.name),
            professionalName: appointment.professional.name,
            establishment: data.establishment,
          }}
        />
        <Link
          to="/agendamentos"
          className="flex h-12 w-full items-center justify-center rounded-xl bg-accent text-base font-semibold text-on-accent hover:bg-accent-hover"
        >
          Ver meus agendamentos
        </Link>
        <Link
          to={`/${data.establishment.slug}`}
          className="flex h-12 w-full items-center justify-center rounded-xl border border-line-strong bg-card text-base font-semibold text-ink hover:bg-soft"
        >
          Voltar para {data.establishment.name}
        </Link>
      </div>
    </div>
  )
}
