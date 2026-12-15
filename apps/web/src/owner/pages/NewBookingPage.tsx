import { CalendarCheck, UserCheck } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { BrandIcon } from '../../components/BrandIcon'
import { Button } from '../../components/Button'
import { CheckRow } from '../../components/CheckRow'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { TextField } from '../../components/TextField'
import { ApiError } from '../../lib/api'
import { dayInZone, formatDayLong, formatDuration, formatPrice, shiftDay, timeInZone } from '../../lib/format'
import { formatPhone } from '../../lib/phone'
import { MAX_SERVICES_PER_BOOKING, totalDuration } from '../../lib/services'
import { confirmationMessage, whatsappConfirmationLink } from '../booking-confirmation'
import {
  useClientSuggestions,
  useCreateOwnerBooking,
  useEstablishment,
  useOwnerCoverage,
  useOwnerFitIn,
  useOwnerFreeTimes,
  useProfessionals,
  useServices,
  type ClientSuggestion,
  type OwnerBookingResult,
  type Service,
} from '../queries'

// The owner books a time for a client (who called, sent a WhatsApp or walked
// in): client -> services -> professional -> day and time -> confirm.
// Opened from the schedule with its day and professional filter (?dia=&profissional=);
// without the filter the professional starts as "Qualquer um".

const TIMEZONE = 'America/Sao_Paulo'
const BOOKING_WINDOW_DAYS = 30
const isMobile = (digits: string) => /^[1-9]{2}9\d{8}$/.test(digits)
/** "Qualquer um" in the professional step */
const ANY = 'any'
const todayHere = () => dayInZone(new Date().toISOString(), TIMEZONE)

export function NewBookingPage() {
  const [params] = useSearchParams()
  const today = todayHere()
  const lastDay = shiftDay(today, BOOKING_WINDOW_DAYS - 1)
  const dayParam = params.get('dia')
  const startDay = dayParam && dayParam >= today && dayParam <= lastDay ? dayParam : today

  const establishment = useEstablishment()
  const services = useServices()
  const professionals = useProfessionals()

  const [result, setResult] = useState<OwnerBookingResult | null>(null)

  const error = establishment.error ?? services.error ?? professionals.error
  if (error) return <ErrorBlock error={error} onRetry={() => window.location.reload()} />
  if (!establishment.data || !services.data || !professionals.data) return <LoadingBlock />

  if (result) return <Created result={result} />

  return (
    <BookingForm
      services={services.data.services.filter((s) => s.active)}
      professionals={professionals.data.professionals.filter((p) => p.active)}
      startDay={startDay}
      startProfessional={params.get('profissional')}
      today={today}
      lastDay={lastDay}
      onCreated={setResult}
    />
  )
}

type FormProps = {
  services: Service[]
  professionals: { id: string; name: string; services: { id: string }[] }[]
  startDay: string
  startProfessional: string | null
  today: string
  lastDay: string
  onCreated: (result: OwnerBookingResult) => void
}

function BookingForm({ services, professionals, startDay, startProfessional, today, lastDay, onCreated }: FormProps) {
  // ─── 1. Client ───
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [account, setAccount] = useState<ClientSuggestion | null>(null)
  const [picked, setPicked] = useState(false) // a suggestion was tapped: hide the list
  const phoneDigits = phone.replace(/\D/g, '')
  const search = picked ? '' : phoneDigits.length >= 2 && name.trim().length < 2 ? phoneDigits : name
  const suggestions = useClientSuggestions(search)
  const clientReady = name.trim().length >= 2 && isMobile(phoneDigits)

  function pick(s: ClientSuggestion) {
    setName(s.name)
    setPhone(formatPhone(s.phone ?? ''))
    setAccount(s.hasAccount ? s : null)
    setPicked(true)
  }
  // Typing again: it's no longer the picked account (never linked by the mobile on its own)
  function typed(change: () => void) {
    change()
    setAccount(null)
    setPicked(false)
  }

  // ─── 2. Services (list order = by name, like the page) ───
  const [serviceIds, setServiceIds] = useState<string[]>([])
  const chosen = services.filter((s) => serviceIds.includes(s.id))
  const duration = totalDuration(chosen)
  function toggleService(id: string) {
    setServiceIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
    pickTime(null)
  }

  // ─── 3. Professional: only who does all the chosen services, or "Qualquer um" of them ───
  const able = professionals.filter((p) => chosen.every((s) => p.services.some((ps) => ps.id === s.id)))
  const nameOf = (id: string) => professionals.find((p) => p.id === id)?.name ?? ''
  const [choice, setChoice] = useState<string>(startProfessional ?? ANY)
  const anyone = choice === ANY
  const professional = anyone ? null : (able.find((p) => p.id === choice) ?? null)
  const professionalReady = anyone ? able.length > 0 : Boolean(professional)

  // ─── 4. Day and time ───
  const [day, setDay] = useState(startDay)
  const [time, setTime] = useState<string | null>(null)
  const [custom, setCustom] = useState(false)
  const [customTime, setCustomTime] = useState('')
  // "Qualquer um": who will do it, picked by the owner among the free ones (null = the suggested one)
  const [assigned, setAssigned] = useState<string | null>(null)
  function pickTime(value: string | null) {
    setTime(value)
    setAssigned(null)
  }
  const serviceIdList = chosen.map((s) => s.id)
  const freeTimes = useOwnerFreeTimes({
    serviceIds: serviceIdList,
    professionalId: professional?.id ?? null,
    date: day,
    enabled: professionalReady && !custom,
  })
  const finalTime = custom ? (/^\d{2}:\d{2}$/.test(customTime) ? customTime : null) : time
  // Fit-in with "Qualquer um": who has nothing at that time
  const fitIn = useOwnerFitIn({ serviceIds: serviceIdList, date: day, time: finalTime, enabled: anyone && custom })
  const freeHere = custom
    ? (fitIn.data?.professionalIds ?? [])
    : (freeTimes.data?.times.find((t) => t.time === time)?.professionalIds ?? [])
  // The suggested one comes first (the client's "qualquer um" rule: fewest bookings that day)
  const assignedId = assigned && freeHere.includes(assigned) ? assigned : (freeHere[0] ?? null)
  const finalProfessionalId = anyone ? assignedId : (professional?.id ?? null)

  // ─── 5. Confirm ───
  const coverage = useOwnerCoverage({ clientId: account?.id ?? null, serviceIds: chosen.map((s) => s.id), date: day, time: finalTime })
  const planOf = (id: string) => coverage.data?.services.find((c) => c.serviceId === id)?.planName ?? null
  const totalCents = chosen.reduce((sum, s) => sum + (planOf(s.id) ? 0 : s.priceCents), 0)

  const create = useCreateOwnerBooking()
  const [error, setError] = useState<string | null>(null)
  const ready = clientReady && chosen.length > 0 && finalProfessionalId && finalTime

  async function submit() {
    if (!ready || !finalProfessionalId || !finalTime) return
    setError(null)
    try {
      const result = await create.mutateAsync({
        client: account ? { type: 'account', id: account.id } : { type: 'no-login', name: name.trim(), phone: phoneDigits },
        serviceIds: chosen.map((s) => s.id),
        professionalId: finalProfessionalId,
        anyProfessional: anyone,
        date: day,
        time: finalTime,
        custom,
      })
      onCreated(result)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível agendar. Tente novamente.')
      if (err instanceof ApiError && err.status === 409) {
        if (!custom) pickTime(null)
        if (anyone && custom) fitIn.refetch()
        else freeTimes.refetch()
      }
    }
  }

  const list = useMemo(() => suggestions.data?.clients ?? [], [suggestions.data])

  return (
    <>
      <PageHeader title="Novo agendamento" backTo={`/painel/agenda${startDay !== today ? `?dia=${startDay}` : ''}`} />

      <div className="space-y-5 pb-4">
        <Step number={1} title="Cliente">
          <div className="space-y-3">
            <TextField
              label="Nome"
              autoComplete="off"
              value={name}
              onChange={(e) => typed(() => setName(e.target.value))}
            />
            <TextField
              label="Celular"
              inputMode="tel"
              autoComplete="off"
              placeholder="(00) 00000-0000"
              value={phone}
              onChange={(e) => typed(() => setPhone(formatPhone(e.target.value)))}
              error={phoneDigits.length >= 10 && !isMobile(phoneDigits) ? 'Celular inválido. Informe DDD + 9 números' : undefined}
            />
            {!picked && list.length > 0 && search.trim().length >= 2 && (
              <ul className="overflow-hidden rounded-xl ring-1 ring-line" aria-label="Clientes que já agendaram">
                {list.map((s) => (
                  <li key={s.id} className="border-b border-line-soft last:border-b-0">
                    <button type="button" onClick={() => pick(s)} className="w-full px-4 py-2.5 text-left hover:bg-soft">
                      <span className="block font-medium text-ink">{s.name}</span>
                      <span className="block text-sm text-ink-faint">
                        {s.phone ? formatPhone(s.phone) : 'Sem celular'}
                        {s.hasAccount && ' · Tem conta no Kortakí'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {account && (
              <p className="flex items-center gap-1.5 text-sm text-ok">
                <UserCheck className="size-4" aria-hidden />
                Tem conta no Kortakí: o agendamento aparece no app dele.
              </p>
            )}
          </div>
        </Step>

        <Step number={2} title="Serviços" detail={`Até ${MAX_SERVICES_PER_BOOKING}`}>
          <ul className="-mx-4 divide-y divide-line-soft">
            {services.map((s) => {
              const checked = serviceIds.includes(s.id)
              const full = !checked && serviceIds.length >= MAX_SERVICES_PER_BOOKING
              return (
                <li key={s.id} className={full ? 'pointer-events-none opacity-40' : ''}>
                  <CheckRow
                    checked={checked}
                    onChange={() => toggleService(s.id)}
                    label={s.name}
                    detail={`${formatDuration(s.durationMinutes)} · ${formatPrice(s.priceCents)}`}
                  />
                </li>
              )
            })}
          </ul>
          {chosen.length > 1 && <p className="mt-2 text-sm text-ink-muted">Duração total: {formatDuration(duration)}</p>}
        </Step>

        {chosen.length > 0 && (
          <Step number={3} title="Profissional">
            {able.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhum profissional faz todos os serviços escolhidos.</p>
            ) : (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Profissional">
                <Chip
                  selected={anyone}
                  onClick={() => {
                    setChoice(ANY)
                    pickTime(null)
                  }}
                >
                  Qualquer um
                </Chip>
                {able.map((p) => (
                  <Chip
                    key={p.id}
                    selected={professional?.id === p.id}
                    onClick={() => {
                      setChoice(p.id)
                      pickTime(null)
                    }}
                  >
                    {p.name}
                  </Chip>
                ))}
              </div>
            )}
          </Step>
        )}

        {professionalReady && chosen.length > 0 && (
          <Step number={4} title="Dia e horário">
            <label className="block text-sm font-medium text-ink-soft">
              Dia
              <input
                type="date"
                min={today}
                max={lastDay}
                value={day}
                onChange={(e) => {
                  if (e.target.value) setDay(e.target.value)
                  pickTime(null)
                }}
                className="mt-1 block h-11 w-full rounded-xl border border-line-strong bg-card px-3 text-base text-ink"
              />
            </label>
            <p className="mt-1 text-sm text-ink-faint first-letter:uppercase">{formatDayLong(day)}</p>

            <div className="mt-4">
              {!custom &&
                (freeTimes.isPending ? (
                  <p className="text-sm text-ink-faint">Carregando horários...</p>
                ) : freeTimes.data && freeTimes.data.times.length > 0 ? (
                  <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Horários livres">
                    {freeTimes.data.times.map((t) => (
                      <Chip key={t.time} selected={time === t.time} onClick={() => pickTime(t.time)} block>
                        {t.time}
                      </Chip>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-ink-muted">Nenhum horário livre neste dia.</p>
                ))}

              <label className="mt-4 flex items-center gap-2 text-sm font-medium text-ink">
                <input
                  type="checkbox"
                  checked={custom}
                  onChange={(e) => {
                    setCustom(e.target.checked)
                    pickTime(null)
                  }}
                  className="size-5 accent-accent"
                />
                Outro horário (encaixe)
              </label>
              {custom && (
                <div className="mt-2">
                  <TextField
                    label="Horário"
                    type="time"
                    value={customTime}
                    onChange={(e) => {
                      setCustomTime(e.target.value)
                      setAssigned(null)
                    }}
                  />
                  <p className="mt-1 text-xs text-ink-faint">
                    {professional
                      ? `Pode ser fora do expediente, desde que não fique por cima de outro agendamento de ${professional.name}.`
                      : 'Pode ser fora do expediente. O app escolhe um profissional que não tenha nada nesse horário.'}
                  </p>
                </div>
              )}

              {anyone && finalTime && (
                <FreeProfessionals
                  loading={custom && fitIn.isPending}
                  free={freeHere}
                  selected={assignedId}
                  nameOf={nameOf}
                  onSelect={setAssigned}
                />
              )}
            </div>
          </Step>
        )}

        {ready && finalProfessionalId && finalTime && (
          <Step number={5} title="Confirmação">
            <dl className="space-y-2 text-sm">
              <Row label="Cliente">
                {name.trim()} · {formatPhone(phoneDigits)}
                {!account && <span className="block text-xs text-ink-faint">Sem conta no Kortakí</span>}
              </Row>
              <Row label="Serviços">
                <ul>
                  {chosen.map((s) => (
                    <li key={s.id} className="flex justify-between gap-3">
                      <span>{s.name}</span>
                      {planOf(s.id) ? (
                        <span className="text-right">
                          <span className="text-ink-subtle line-through">{formatPrice(s.priceCents)}</span> R$ 0,00
                          <span className="block text-xs text-ok">No plano · {planOf(s.id)}</span>
                        </span>
                      ) : (
                        <span>{formatPrice(s.priceCents)}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </Row>
              <Row label="Profissional">{nameOf(finalProfessionalId)}</Row>
              <Row label="Horário">
                <span className="first-letter:uppercase">{formatDayLong(day)}</span>, às {finalTime}
                {custom && <span className="block text-xs text-ink-faint">Encaixe · {formatDuration(duration)}</span>}
              </Row>
              <Row label="Valor">
                <span className="font-semibold text-ink">{formatPrice(totalCents)}</span>
              </Row>
            </dl>

            {error && (
              <div className="mt-4">
                <FormAlert message={error} />
              </div>
            )}
            <Button type="button" className="mt-4" loading={create.isPending} onClick={submit}>
              Agendar
            </Button>
          </Step>
        )}
      </div>
    </>
  )
}

/** "Qualquer um": who is free at the chosen time, one already picked; the owner can switch. */
function FreeProfessionals({
  loading,
  free,
  selected,
  nameOf,
  onSelect,
}: {
  loading: boolean
  free: string[]
  selected: string | null
  nameOf: (id: string) => string
  onSelect: (id: string) => void
}) {
  if (loading) return <p className="mt-4 text-sm text-ink-faint">Procurando profissional livre...</p>
  if (free.length === 0) {
    return (
      <p className="mt-4 text-sm font-medium text-danger" role="alert">
        Nenhum profissional livre nesse horário
      </p>
    )
  }
  return (
    <div className="mt-4">
      <p className="text-sm text-ink-muted">
        {free.length > 1 ? 'Livres' : 'Livre'}: {free.map(nameOf).join(', ')}
      </p>
      {free.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Quem vai atender">
          {free.map((id) => (
            <Chip key={id} selected={selected === id} onClick={() => onSelect(id)}>
              {nameOf(id)}
            </Chip>
          ))}
        </div>
      )}
    </div>
  )
}

function Step({ number, title, detail, children }: { number: number; title: string; detail?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-card p-4 ring-1 ring-line">
      <h2 className="mb-3 flex items-center gap-2 font-semibold text-ink">
        <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs text-on-accent" aria-hidden>
          {number}
        </span>
        {title}
        {detail && <span className="text-sm font-normal text-ink-faint">· {detail}</span>}
      </h2>
      {children}
    </section>
  )
}

function Chip({ selected, onClick, block, children }: { selected: boolean; onClick: () => void; block?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`h-11 rounded-xl px-4 text-sm font-semibold ring-1 ${block ? 'w-full px-0' : ''} ${
        selected ? 'bg-accent text-on-accent ring-accent' : 'bg-card text-ink ring-line hover:ring-accent'
      }`}
    >
      {children}
    </button>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 text-ink-faint">{label}</dt>
      <dd className="min-w-0 flex-1 text-ink">{children}</dd>
    </div>
  )
}

// ─── Done ────────────────────────────────────────────────

function Created({ result }: { result: OwnerBookingResult }) {
  const { appointment: a, establishment: e } = result
  const day = dayInZone(a.startsAt, e.timezone)
  const message = confirmationMessage({
    clientName: a.client.name,
    establishmentName: e.name,
    startsAt: a.startsAt,
    timezone: e.timezone,
    serviceNames: a.services.map((s) => s.name),
    professionalName: a.professional.name,
    address: e,
  })

  return (
    <div className="flex flex-col items-center pt-8 text-center">
      <CalendarCheck className="size-12 text-ok" aria-hidden />
      <h1 className="mt-4 text-2xl font-semibold text-ink">Agendamento criado</h1>
      <p className="mt-2 text-ink-muted">
        {a.client.name} · <span className="first-letter:uppercase">{formatDayLong(day)}</span>, às{' '}
        {timeInZone(a.startsAt, e.timezone)} com {a.professional.name}
      </p>
      <p className="mt-1 text-sm text-ink-faint">A pagar no local: {formatPrice(a.payAtPlaceCents)}</p>
      {result.professionalChanged && (
        <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
          O profissional escolhido foi ocupado nesse meio tempo. Quem vai atender é {a.professional.name}.
        </p>
      )}

      <div className="mt-8 w-full space-y-3">
        {a.client.phone && (
          <a
            href={whatsappConfirmationLink(a.client.phone, message)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ok-solid font-semibold text-white hover:bg-ok-solid-hover"
          >
            <BrandIcon brand="whatsapp" className="size-5" />
            Enviar confirmação no WhatsApp
          </a>
        )}
        <Link
          to={`/painel/agenda${day !== todayHere() ? `?dia=${day}` : ''}`}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-card font-semibold text-ink ring-1 ring-line-strong hover:bg-soft"
        >
          Voltar para a agenda
        </Link>
      </div>
    </div>
  )
}
