import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Circle, MessageCircle, Plus, Repeat } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { FormAlert } from '../../components/FormAlert'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { ApiError } from '../../lib/api'
import { formatDayLong, formatPrice, shiftDay, timeInZone } from '../../lib/format'
import { formatPhone } from '../../lib/phone'
import { namesOf } from '../../lib/services'
import {
  useDayAppointments,
  useEstablishment,
  useProfessionals,
  useSetAppointmentStatus,
  type OwnerAppointment,
  type OwnerAppointmentStatus,
  type Setup,
} from '../queries'
import { ShareLinkCard } from '../ShareLinkCard'

/** "?dia=...&profissional=..." for the new booking screen (only what is set). */
function newBookingQuery(day: string | null, professional: string | null) {
  const query = new URLSearchParams()
  if (day) query.set('dia', day)
  if (professional) query.set('profissional', professional)
  const text = query.toString()
  return text ? `?${text}` : ''
}

/** Day's schedule. The day and the professional filter live in the address (?dia=&profissional=). */
export function AgendaPage() {
  const [params, setParams] = useSearchParams()
  const dayParam = /^\d{4}-\d{2}-\d{2}$/.test(params.get('dia') ?? '') ? params.get('dia') : null
  const professionalFilter = params.get('profissional')

  const { data, isPending, isFetching, error, refetch } = useDayAppointments(dayParam)
  const professionals = useProfessionals()
  const establishment = useEstablishment()

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }

  const setup = establishment.data?.setup
  const setupDone = setup && setup.services > 0 && setup.professionals > 0 && setup.businessHours > 0

  return (
    <>
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-zinc-900">Agenda</h1>
        {/* The owner books for a client (phone, WhatsApp or walk-in), on the day and professional on screen */}
        <Link
          to={`/painel/agenda/novo${newBookingQuery(dayParam, professionalFilter)}`}
          className="flex h-10 items-center gap-1 rounded-xl bg-zinc-900 px-4 text-sm font-semibold text-white hover:bg-zinc-800"
        >
          <Plus className="size-4" aria-hidden />
          Novo
        </Link>
      </header>

      {setup && !setupDone && establishment.data && (
        <div className="mb-6 space-y-4">
          <FirstSteps setup={setup} />
          <ShareLinkCard slug={establishment.data.establishment.slug} name={establishment.data.establishment.name} />
        </div>
      )}

      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : (
        <>
          <DayNavigator
            date={data.date}
            today={data.today}
            loading={isFetching}
            onChange={(day) => update({ dia: day === data.today ? null : day })}
          />

          {professionals.data && professionals.data.professionals.filter((p) => p.active).length > 1 && (
            <ProfessionalFilter
              professionals={professionals.data.professionals.filter((p) => p.active)}
              selected={professionalFilter}
              onChange={(id) => update({ profissional: id })}
            />
          )}

          <DayList
            appointments={data.appointments.filter((a) => !professionalFilter || a.professional.id === professionalFilter)}
            timezone={data.timezone}
            showProfessional={!professionalFilter}
          />
        </>
      )}
    </>
  )
}

// ─── Day navigation ──────────────────────────────────────

function dayTitle(date: string, today: string) {
  if (date === today) return 'Hoje'
  if (date === shiftDay(today, 1)) return 'Amanhã'
  if (date === shiftDay(today, -1)) return 'Ontem'
  return null
}

type DayNavigatorProps = { date: string; today: string; loading: boolean; onChange: (day: string) => void }

function DayNavigator({ date, today, loading, onChange }: DayNavigatorProps) {
  const title = dayTitle(date, today)
  const arrow =
    'flex size-11 shrink-0 items-center justify-center rounded-xl bg-white text-zinc-700 ring-1 ring-zinc-200 hover:bg-zinc-50'

  return (
    <div className="mb-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => onChange(shiftDay(date, -1))} className={arrow} aria-label="Dia anterior">
          <ChevronLeft className="size-5" aria-hidden />
        </button>

        {/* Tapping the date opens the phone's calendar */}
        <label className="relative flex h-11 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center rounded-xl bg-white ring-1 ring-zinc-200 hover:bg-zinc-50">
          <span className={`text-sm font-semibold text-zinc-900 ${loading ? 'opacity-50' : ''}`}>
            {title ?? formatDayLong(date).split(',')[0]}
          </span>
          <span className="text-xs text-zinc-500 first-letter:uppercase">
            {title ? formatDayLong(date) : formatDayLong(date).split(', ')[1]}
          </span>
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && onChange(e.target.value)}
            onClick={(e) => e.currentTarget.showPicker?.()}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label="Escolher dia"
          />
        </label>

        <button type="button" onClick={() => onChange(shiftDay(date, 1))} className={arrow} aria-label="Próximo dia">
          <ChevronRight className="size-5" aria-hidden />
        </button>
      </div>

      {date !== today && (
        <button
          type="button"
          onClick={() => onChange(today)}
          className="mt-2 w-full rounded-lg py-1 text-sm font-semibold text-zinc-700 hover:bg-zinc-100"
        >
          Voltar para hoje
        </button>
      )}
    </div>
  )
}

// ─── Professional filter ─────────────────────────────────

type ProfessionalFilterProps = {
  professionals: { id: string; name: string }[]
  selected: string | null
  onChange: (id: string | null) => void
}

function ProfessionalFilter({ professionals, selected, onChange }: ProfessionalFilterProps) {
  const options = [{ id: null, name: 'Todos' }, ...professionals]

  return (
    <div className="-mx-5 mb-4 overflow-x-auto px-5" role="radiogroup" aria-label="Profissional">
      <div className="flex gap-2">
        {options.map((option) => {
          const active = option.id === selected
          return (
            <button
              key={option.id ?? 'all'}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(option.id)}
              className={`h-9 shrink-0 rounded-full px-4 text-sm font-medium transition ${
                active ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-700 ring-1 ring-zinc-200 hover:ring-zinc-400'
              }`}
            >
              {option.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ─── List of the day ─────────────────────────────────────

type DayListProps = { appointments: OwnerAppointment[]; timezone: string; showProfessional: boolean }

function DayList({ appointments, timezone, showProfessional }: DayListProps) {
  const active = appointments.filter((a) => a.status !== 'CANCELLED')
  const cancelled = appointments.filter((a) => a.status === 'CANCELLED')
  // Expected revenue: what is still going to happen or already happened
  // Services covered by a plan: already paid in the monthly plan, not at the place
  const expected = active
    .filter((a) => a.status !== 'NO_SHOW')
    .reduce((sum, a) => sum + a.payAtPlaceCents, 0)

  if (appointments.length === 0) {
    return (
      <section className="flex flex-col items-center rounded-2xl bg-white px-6 py-10 text-center ring-1 ring-zinc-200">
        <CalendarDays className="size-10 text-zinc-300" aria-hidden />
        <p className="mt-3 font-medium text-zinc-900">Nenhum agendamento neste dia</p>
        <p className="mt-1 text-sm text-zinc-500">Quando seus clientes agendarem, os horários aparecem aqui.</p>
      </section>
    )
  }

  return (
    <>
      <p className="mb-3 text-sm text-zinc-600">
        {active.length} {active.length === 1 ? 'agendamento' : 'agendamentos'} · {formatPrice(expected)} previstos
      </p>

      <div className="space-y-3">
        {active.map((a) => (
          <AppointmentItem key={a.id} appointment={a} timezone={timezone} showProfessional={showProfessional} />
        ))}
      </div>

      {cancelled.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-medium text-zinc-500">Cancelados ({cancelled.length})</h2>
          <div className="space-y-3">
            {cancelled.map((a) => (
              <AppointmentItem key={a.id} appointment={a} timezone={timezone} showProfessional={showProfessional} />
            ))}
          </div>
        </section>
      )}
    </>
  )
}

const STATUS_BADGE: Partial<Record<OwnerAppointmentStatus, { label: string; className: string }>> = {
  COMPLETED: { label: 'Concluído', className: 'bg-emerald-50 text-emerald-700' },
  NO_SHOW: { label: 'Não compareceu', className: 'bg-amber-50 text-amber-800' },
  CANCELLED: { label: 'Cancelado', className: 'bg-red-50 text-red-700' },
}

type ItemProps = { appointment: OwnerAppointment; timezone: string; showProfessional: boolean }

function AppointmentItem({ appointment: a, timezone, showProfessional }: ItemProps) {
  const setStatus = useSetAppointmentStatus()
  const [error, setError] = useState<string | null>(null)

  const now = new Date()
  const started = new Date(a.startsAt) <= now
  const ended = new Date(a.endsAt) <= now
  const isActive = a.status === 'PENDING' || a.status === 'CONFIRMED'
  const cancelled = a.status === 'CANCELLED'
  const badge = STATUS_BADGE[a.status]
  const covered = a.services.filter((s) => s.planName)

  async function change(status: 'CANCELLED' | 'COMPLETED' | 'NO_SHOW') {
    if (status === 'CANCELLED' && !window.confirm(`Cancelar o horário de ${a.client.name}? Isso não pode ser desfeito.`)) {
      return
    }
    setError(null)
    try {
      await setStatus.mutateAsync({ id: a.id, status })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível alterar. Tente novamente.')
    }
  }

  const button =
    'flex h-9 flex-1 items-center justify-center rounded-lg border border-zinc-300 px-2 text-sm font-semibold hover:bg-zinc-50 disabled:opacity-60'
  const smallLink = 'text-sm font-medium text-zinc-500 underline hover:text-zinc-900 disabled:opacity-60'

  return (
    <article className={`rounded-2xl bg-white p-4 ring-1 ring-zinc-200 ${cancelled ? 'opacity-70' : ''}`}>
      <div className="flex gap-4">
        <div className={`w-14 shrink-0 ${cancelled ? 'text-zinc-400 line-through' : ''}`}>
          <p className="font-semibold text-zinc-900">{timeInZone(a.startsAt, timezone)}</p>
          <p className="text-sm text-zinc-500">{timeInZone(a.endsAt, timezone)}</p>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className={`truncate font-medium ${cancelled ? 'text-zinc-500 line-through' : 'text-zinc-900'}`}>
              {a.client.name}
            </p>
            {badge && (
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>
                {badge.label}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-sm text-zinc-600">
            <span className={a.services.length > 1 ? 'min-w-0' : 'min-w-0 truncate'}>{namesOf(a.services)}</span>
            {showProfessional && (
              <>
                <span aria-hidden>·</span>
                <Avatar name={a.professional.name} url={a.professional.avatarUrl} size="size-5" textSize="text-[0.625rem]" />
                <span className="shrink-0">{a.professional.name}</span>
              </>
            )}
          </div>
          {a.bookedByOwner && <p className="mt-0.5 text-xs text-zinc-500">Agendado pelo estabelecimento</p>}
          {covered.length > 0 && (
            <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">
              <Repeat className="size-3 shrink-0" aria-hidden />
              {covered.length === a.services.length
                ? `Plano ${covered[0].planName} · não paga no local`
                : `Plano ${covered[0].planName}: ${namesOf(covered)} · paga ${formatPrice(a.payAtPlaceCents)} no local`}
            </p>
          )}
          {a.client.phone && !cancelled && (
            <a
              href={`https://wa.me/55${a.client.phone}`}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex items-center gap-1.5 text-sm text-emerald-700 hover:underline"
            >
              <MessageCircle className="size-4" aria-hidden />
              {formatPhone(a.client.phone)}
            </a>
          )}
        </div>
      </div>

      {/* Actions: each one only when it makes sense (the API checks the same rules) */}
      {isActive && (started || !ended) && (
        <div className="mt-3 flex gap-2 border-t border-zinc-100 pt-3">
          {started && (
            <>
              <button type="button" disabled={setStatus.isPending} onClick={() => change('COMPLETED')} className={`${button} text-emerald-700`}>
                Concluído
              </button>
              <button type="button" disabled={setStatus.isPending} onClick={() => change('NO_SHOW')} className={`${button} text-amber-800`}>
                Não compareceu
              </button>
            </>
          )}
          {!ended && (
            <button type="button" disabled={setStatus.isPending} onClick={() => change('CANCELLED')} className={`${button} text-red-600`}>
              Cancelar
            </button>
          )}
        </div>
      )}

      {/* Marked by mistake: switch between completed and no-show */}
      {a.status === 'COMPLETED' && (
        <button type="button" disabled={setStatus.isPending} onClick={() => change('NO_SHOW')} className={`mt-2 ${smallLink}`}>
          Marcar como não compareceu
        </button>
      )}
      {a.status === 'NO_SHOW' && (
        <button type="button" disabled={setStatus.isPending} onClick={() => change('COMPLETED')} className={`mt-2 ${smallLink}`}>
          Marcar como concluído
        </button>
      )}

      {error && (
        <div className="mt-3">
          <FormAlert message={error} />
        </div>
      )}
    </article>
  )
}

// ─── First steps (until the setup is complete) ───────────

function FirstSteps({ setup }: { setup: Setup }) {
  const steps = [
    { done: setup.services > 0, label: 'Cadastre seus serviços', to: '/painel/servicos' },
    { done: setup.professionals > 0, label: 'Cadastre sua equipe', to: '/painel/equipe' },
    { done: setup.businessHours > 0, label: 'Defina o horário de funcionamento', to: '/painel/ajustes/horarios' },
  ]
  const doneCount = steps.filter((s) => s.done).length

  return (
    <section className="rounded-2xl bg-white p-5 ring-1 ring-zinc-200">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold text-zinc-900">Primeiros passos</h2>
        <span className="text-sm text-zinc-500">
          {doneCount} de {steps.length}
        </span>
      </div>
      <p className="mt-1 text-sm text-zinc-600">Complete para começar a receber agendamentos.</p>

      <ul className="mt-4 divide-y divide-zinc-100">
        {steps.map((step) => (
          <li key={step.to}>
            <Link to={step.to} className="flex items-center gap-3 py-3">
              {step.done ? (
                <CheckCircle2 className="size-6 shrink-0 text-emerald-600" aria-label="Feito" />
              ) : (
                <Circle className="size-6 shrink-0 text-zinc-300" aria-label="A fazer" />
              )}
              <span className={`flex-1 ${step.done ? 'text-zinc-400 line-through' : 'text-zinc-900'}`}>
                {step.label}
              </span>
              <ChevronRight className="size-5 text-zinc-400" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
