import { CalendarDays, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Circle, Plus, Repeat } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { FormAlert } from '../../components/FormAlert'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { ApiError } from '../../lib/api'
import { formatDayLong, formatPrice, shiftDay, timeInZone } from '../../lib/format'
import { formatPhone } from '../../lib/phone'
import { namesOf, planLabel } from '../../lib/services'
import {
  cardActions,
  dayKind,
  splitAgenda,
  summaryBoxes,
  totalOf,
  type CardAction,
  type DayKind,
  type GroupTotal,
} from '../agenda-sections'
import {
  useDayAppointments,
  useEstablishment,
  useProfessionals,
  useSetAppointmentStatus,
  type OwnerAppointment,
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
            kind={dayKind(data.date, data.today)}
            showProfessional={!professionalFilter}
            newBookingHref={`/painel/agenda/novo${newBookingQuery(dayParam, professionalFilter)}`}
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

type DayListProps = {
  appointments: OwnerAppointment[]
  timezone: string
  kind: DayKind
  showProfessional: boolean
  /** Same screen as the "+ Novo" at the top (day and professional on screen) */
  newBookingHref: string
}

function DayList({ appointments, timezone, kind, showProfessional, newBookingHref }: DayListProps) {
  const { upcoming, attended, noShows, cancelled } = splitAgenda(appointments, new Date())
  const item = (a: OwnerAppointment, highlight?: 'next' | 'now') => (
    <AppointmentItem
      key={a.id}
      appointment={a}
      timezone={timezone}
      showProfessional={showProfessional}
      highlight={highlight}
    />
  )
  // Today: the next one (or the one happening now) stands out
  const first = kind === 'today' ? upcoming[0] : undefined
  const firstHighlight = first && (new Date(first.startsAt) <= new Date() ? 'now' : 'next')

  return (
    <>
      <DaySummary
        kind={kind}
        upcoming={totalOf(upcoming)}
        attended={totalOf(attended)}
        missed={noShows.length + cancelled.length}
        cancelled={cancelled.length}
      />

      <div className="space-y-6">
        {/* Always shown, even empty: it's where the owner looks first */}
        <ListSection title="Agendados" count={upcoming.length}>
          {upcoming.length > 0 ? (
            upcoming.map((a) => item(a, a === first ? firstHighlight : undefined))
          ) : (
            <div className="flex flex-col items-center rounded-2xl bg-white px-6 py-6 text-center ring-1 ring-zinc-200">
              <CalendarDays className="size-8 text-zinc-300" aria-hidden />
              <p className="mt-2 text-sm text-zinc-600">Nenhum agendamento a seguir neste dia.</p>
              {/* A past day can't get new bookings (the new booking screen starts today) */}
              {kind !== 'past' && (
                <Link
                  to={newBookingHref}
                  className="mt-3 flex h-10 items-center gap-1 rounded-xl bg-zinc-900 px-4 text-sm font-semibold text-white hover:bg-zinc-800"
                >
                  <Plus className="size-4" aria-hidden />
                  Novo agendamento
                </Link>
              )}
            </div>
          )}
        </ListSection>
        {/* Always starts closed: what matters on the schedule is what's still coming */}
        {attended.length > 0 && (
          <Collapsible title={`Atendidos (${attended.length}) · ${formatPrice(totalOf(attended).cents)}`}>
            {attended.map((a) => item(a))}
          </Collapsible>
        )}
        {noShows.length > 0 && (
          <ListSection title="Faltas" count={noShows.length}>
            {noShows.map((a) => item(a))}
          </ListSection>
        )}
        {cancelled.length > 0 && (
          <Collapsible title={`Cancelados (${cancelled.length})`} muted>
            {cancelled.map((a) => item(a))}
          </Collapsible>
        )}
      </div>
    </>
  )
}

function ListSection({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold text-zinc-700">
        {title} <span className="font-normal text-zinc-500">({count})</span>
      </h2>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

/** Closed section; the title opens it, with an arrow that turns. */
function Collapsible({ title, muted, children }: { title: string; muted?: boolean; children: ReactNode }) {
  return (
    <details className="group">
      <summary
        className={`flex cursor-pointer list-none items-center gap-1 text-sm font-semibold hover:text-zinc-900 ${
          muted ? 'text-zinc-500' : 'text-zinc-700'
        }`}
      >
        <ChevronRight className="size-4 shrink-0 transition group-open:rotate-90" aria-hidden />
        {title}
      </summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  )
}

// ─── Summary of the day ──────────────────────────────────

type DaySummaryProps = { kind: DayKind; upcoming: GroupTotal; attended: GroupTotal; missed: number; cancelled: number }

/** Small numbers at the top: what was attended, what is ahead, and no-shows/cancellations. */
function DaySummary({ kind, upcoming, attended, missed, cancelled }: DaySummaryProps) {
  const boxes = summaryBoxes(kind)
  return (
    <section aria-label="Resumo do dia" className={`mb-6 grid gap-2 ${boxes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {boxes.map((box) =>
        box === 'attended' ? (
          <SummaryBox key={box} label="Atendidos" total={attended} />
        ) : box === 'upcoming' ? (
          <SummaryBox key={box} label="Agendados" total={upcoming} />
        ) : (
          // Future days: a no-show can't have happened yet
          <SummaryBox
            key={box}
            label={kind === 'future' ? 'Cancelados' : 'Faltas e cancelados'}
            count={kind === 'future' ? cancelled : missed}
          />
        ),
      )}
    </section>
  )
}

function SummaryBox({ label, total, count }: { label: string; total?: GroupTotal; count?: number }) {
  return (
    <div className="min-w-0 rounded-xl bg-white px-3 py-2.5 ring-1 ring-zinc-200">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-zinc-900">{total ? total.count : count}</p>
      {total && <p className="text-sm text-zinc-700">{formatPrice(total.cents)}</p>}
      {/* R$ 0,00 doesn't mean the day earned nothing: the plan was paid in the monthly fee */}
      {total && total.byPlan > 0 && <p className="text-xs text-violet-700">{total.byPlan} pelo plano</p>}
    </div>
  )
}

type ItemProps = {
  appointment: OwnerAppointment
  timezone: string
  showProfessional: boolean
  /** Today's next booking ("Próximo") or the one happening now ("Agora") */
  highlight?: 'next' | 'now'
}

const STATUS_TAG: Partial<Record<OwnerAppointment['status'], { label: string; className: string }>> = {
  COMPLETED: { label: 'Concluído', className: 'bg-emerald-50 text-emerald-700' },
  NO_SHOW: { label: 'Não compareceu', className: 'bg-amber-50 text-amber-800' },
}

function AppointmentItem({ appointment: a, timezone, showProfessional, highlight }: ItemProps) {
  const setStatus = useSetAppointmentStatus()
  const [error, setError] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)

  const cancelled = a.status === 'CANCELLED'
  const tag = STATUS_TAG[a.status]
  const covered = a.services.filter((s) => s.planName)
  const plan = covered.length > 0 ? planLabel(covered[0].planName!) : null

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

  return (
    <article
      // While the menu is open, the card stays above the next ones (so the menu isn't covered)
      className={`rounded-2xl bg-white p-4 ${highlight ? 'ring-2 ring-zinc-900' : 'ring-1 ring-zinc-200'} ${
        menuOpen ? 'relative z-20' : ''
      }`}
    >
      {highlight && (
        <p className="mb-2 text-xs font-semibold tracking-wide text-zinc-900 uppercase">
          {highlight === 'now' ? 'Agora' : 'Próximo'}
        </p>
      )}
      <div className="flex gap-3">
        <div className={`w-12 shrink-0 ${cancelled ? 'text-zinc-400 line-through opacity-70' : ''}`}>
          <p className="font-semibold text-zinc-900">{timeInZone(a.startsAt, timezone)}</p>
          <p className="text-sm text-zinc-500">{timeInZone(a.endsAt, timezone)}</p>
        </div>

        <div className={`min-w-0 flex-1 ${cancelled ? 'opacity-70' : ''}`}>
          <p className={`truncate font-medium ${cancelled ? 'text-zinc-500 line-through' : 'text-zinc-900'}`}>
            {a.client.name}
          </p>
          {tag && (
            <p className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${tag.className}`}>
              {tag.label}
            </p>
          )}
          {/* Flows like text: a long list of services wraps and the professional follows it */}
          <div className="text-sm text-zinc-600">
            {namesOf(a.services)}
            {showProfessional && (
              <span className="ml-1.5 inline-flex items-center gap-1.5 align-middle whitespace-nowrap">
                <span aria-hidden>·</span>
                <Avatar name={a.professional.name} url={a.professional.avatarUrl} size="size-5" textSize="text-[0.625rem]" />
                {a.professional.name}
              </span>
            )}
          </div>
          {a.bookedByOwner && <p className="mt-0.5 text-xs text-zinc-500">Agendado pelo estabelecimento</p>}
          {/* Plan tag and phone each on their own line, so they don't wrap badly on small screens */}
          {plan && (
            <div className="mt-1.5">
              <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">
                <Repeat className="size-3 shrink-0" aria-hidden />
                <span className="min-w-0">
                  {/* The plan's name is already beside the value */}
                  {covered.length === a.services.length
                    ? 'Pelo plano · não paga no local'
                    : `${namesOf(covered)} pelo plano · paga ${formatPrice(a.payAtPlaceCents)} no local`}
                </span>
              </span>
            </div>
          )}
          {a.client.phone && <p className="mt-1 text-sm text-zinc-500">{formatPhone(a.client.phone)}</p>}
        </div>

        <div className="flex max-w-36 shrink-0 flex-col items-end">
          <div className="-mt-1.5 -mr-1.5 flex items-center">
            {/* Value of the booking: what is paid at the place (R$ 0,00 when the plan covers it all) */}
            <p className={`text-sm font-semibold ${cancelled ? 'text-zinc-400 line-through' : 'text-zinc-900'}`}>
              {formatPrice(a.payAtPlaceCents)}
            </p>
            <CardMenu
              appointment={a}
              open={menuOpen}
              onOpenChange={setMenuOpen}
              disabled={setStatus.isPending}
              onChoose={(action) => {
                if (action === 'complete') change('COMPLETED')
                else if (action === 'no-show') change('NO_SHOW')
                else if (action === 'cancel') change('CANCELLED')
              }}
            />
          </div>
          {plan && <p className="pr-7 text-right text-xs font-medium text-violet-700">{plan}</p>}
        </div>
      </div>

      {error && (
        <div className="mt-3">
          <FormAlert message={error} />
        </div>
      )}
    </article>
  )
}

const ACTION_LABEL: Record<CardAction, string> = {
  complete: 'Marcar como concluído',
  'no-show': 'Marcar como não compareceu',
  cancel: 'Cancelar agendamento',
  whatsapp: 'Chamar no WhatsApp',
}

type CardMenuProps = {
  appointment: OwnerAppointment
  open: boolean
  onOpenChange: (open: boolean) => void
  disabled: boolean
  onChoose: (action: Exclude<CardAction, 'whatsapp'>) => void
}

/** The arrow at the top right of a card: the actions that apply to that booking. */
function CardMenu({ appointment: a, open, onOpenChange, disabled, onChoose }: CardMenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  const actions = cardActions(a, new Date())

  // Closes when tapping outside or pressing Esc
  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onOpenChange(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onOpenChange(false)
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onOpenChange])

  if (actions.length === 0) return null

  const itemClass = 'block w-full px-4 py-3 text-left text-sm font-medium hover:bg-zinc-50 disabled:opacity-60'
  const tone: Record<CardAction, string> = {
    complete: 'text-emerald-700',
    'no-show': 'text-amber-800',
    cancel: 'text-red-600',
    whatsapp: 'text-zinc-900',
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Ações do agendamento de ${a.client.name}`}
        className="flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
      >
        <ChevronDown className={`size-5 transition ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-20 mt-1 w-60 overflow-hidden rounded-xl bg-white py-1 shadow-lg ring-1 ring-zinc-200"
        >
          {actions.map((action) =>
            action === 'whatsapp' ? (
              <a
                key={action}
                role="menuitem"
                href={`https://wa.me/55${a.client.phone}`}
                target="_blank"
                rel="noreferrer"
                onClick={() => onOpenChange(false)}
                className={`${itemClass} ${tone[action]}`}
              >
                {ACTION_LABEL[action]}
              </a>
            ) : (
              <button
                key={action}
                type="button"
                role="menuitem"
                disabled={disabled}
                onClick={() => {
                  onOpenChange(false)
                  onChoose(action)
                }}
                className={`${itemClass} ${tone[action]}`}
              >
                {ACTION_LABEL[action]}
              </button>
            ),
          )}
        </div>
      )}
    </div>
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
