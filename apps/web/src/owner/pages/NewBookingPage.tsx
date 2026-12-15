import { useQuery } from '@tanstack/react-query'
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
import { freeTimesQuery } from '../../public/api'
import { confirmationMessage, whatsappConfirmationLink } from '../booking-confirmation'
import {
  useClientSuggestions,
  useCreateOwnerBooking,
  useEstablishment,
  useOwnerCoverage,
  useProfessionals,
  useServices,
  type ClientSuggestion,
  type OwnerBookingResult,
  type Service,
} from '../queries'

// The owner books a time for a client (who called, sent a WhatsApp or walked
// in): client -> services -> professional -> day and time -> confirm.
// Opened from the schedule with its day and professional filter (?dia=&profissional=).

const TIMEZONE = 'America/Sao_Paulo'
const BOOKING_WINDOW_DAYS = 30
const isMobile = (digits: string) => /^[1-9]{2}9\d{8}$/.test(digits)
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
      slug={establishment.data.establishment.slug}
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
  slug: string
  services: Service[]
  professionals: { id: string; name: string; services: { id: string }[] }[]
  startDay: string
  startProfessional: string | null
  today: string
  lastDay: string
  onCreated: (result: OwnerBookingResult) => void
}

function BookingForm({ slug, services, professionals, startDay, startProfessional, today, lastDay, onCreated }: FormProps) {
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
    setTime(null)
  }

  // ─── 3. Professional: only who does all the chosen services ───
  const able = professionals.filter((p) => chosen.every((s) => p.services.some((ps) => ps.id === s.id)))
  const [professionalId, setProfessionalId] = useState<string | null>(startProfessional)
  const professional = able.find((p) => p.id === professionalId) ?? null

  // ─── 4. Day and time ───
  const [day, setDay] = useState(startDay)
  const [time, setTime] = useState<string | null>(null)
  const [custom, setCustom] = useState(false)
  const [customTime, setCustomTime] = useState('')
  const freeTimes = useQuery({
    ...freeTimesQuery({ slug, serviceIds: chosen.map((s) => s.id), professionalId, date: day }),
    enabled: Boolean(professional && chosen.length),
    staleTime: 0,
  })
  const finalTime = custom ? (/^\d{2}:\d{2}$/.test(customTime) ? customTime : null) : time

  // ─── 5. Confirm ───
  const coverage = useOwnerCoverage({ clientId: account?.id ?? null, serviceIds: chosen.map((s) => s.id), date: day, time: finalTime })
  const planOf = (id: string) => coverage.data?.services.find((c) => c.serviceId === id)?.planName ?? null
  const totalCents = chosen.reduce((sum, s) => sum + (planOf(s.id) ? 0 : s.priceCents), 0)

  const create = useCreateOwnerBooking()
  const [error, setError] = useState<string | null>(null)
  const ready = clientReady && chosen.length > 0 && professional && finalTime

  async function submit() {
    if (!ready || !professional || !finalTime) return
    setError(null)
    try {
      const result = await create.mutateAsync({
        client: account ? { type: 'account', id: account.id } : { type: 'no-login', name: name.trim(), phone: phoneDigits },
        serviceIds: chosen.map((s) => s.id),
        professionalId: professional.id,
        date: day,
        time: finalTime,
        custom,
      })
      onCreated(result)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível agendar. Tente novamente.')
      if (err instanceof ApiError && err.status === 409 && !custom) setTime(null)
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
              <ul className="overflow-hidden rounded-xl ring-1 ring-zinc-200" aria-label="Clientes que já agendaram">
                {list.map((s) => (
                  <li key={s.id} className="border-b border-zinc-100 last:border-b-0">
                    <button type="button" onClick={() => pick(s)} className="w-full px-4 py-2.5 text-left hover:bg-zinc-50">
                      <span className="block font-medium text-zinc-900">{s.name}</span>
                      <span className="block text-sm text-zinc-500">
                        {s.phone ? formatPhone(s.phone) : 'Sem celular'}
                        {s.hasAccount && ' · Tem conta no Kortakí'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {account && (
              <p className="flex items-center gap-1.5 text-sm text-emerald-700">
                <UserCheck className="size-4" aria-hidden />
                Tem conta no Kortakí: o agendamento aparece no app dele.
              </p>
            )}
          </div>
        </Step>

        <Step number={2} title="Serviços" detail={`Até ${MAX_SERVICES_PER_BOOKING}`}>
          <ul className="-mx-4 divide-y divide-zinc-100">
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
          {chosen.length > 1 && <p className="mt-2 text-sm text-zinc-600">Duração total: {formatDuration(duration)}</p>}
        </Step>

        {chosen.length > 0 && (
          <Step number={3} title="Profissional">
            {able.length === 0 ? (
              <p className="text-sm text-zinc-600">Nenhum profissional faz todos os serviços escolhidos.</p>
            ) : (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Profissional">
                {able.map((p) => (
                  <Chip
                    key={p.id}
                    selected={professional?.id === p.id}
                    onClick={() => {
                      setProfessionalId(p.id)
                      setTime(null)
                    }}
                  >
                    {p.name}
                  </Chip>
                ))}
              </div>
            )}
          </Step>
        )}

        {professional && chosen.length > 0 && (
          <Step number={4} title="Dia e horário">
            <label className="block text-sm font-medium text-zinc-700">
              Dia
              <input
                type="date"
                min={today}
                max={lastDay}
                value={day}
                onChange={(e) => {
                  if (e.target.value) setDay(e.target.value)
                  setTime(null)
                }}
                className="mt-1 block h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 text-base text-zinc-900"
              />
            </label>
            <p className="mt-1 text-sm text-zinc-500 first-letter:uppercase">{formatDayLong(day)}</p>

            <div className="mt-4">
              {!custom &&
                (freeTimes.isPending ? (
                  <p className="text-sm text-zinc-500">Carregando horários...</p>
                ) : freeTimes.data && freeTimes.data.times.length > 0 ? (
                  <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Horários livres">
                    {freeTimes.data.times.map((t) => (
                      <Chip key={t} selected={time === t} onClick={() => setTime(t)} block>
                        {t}
                      </Chip>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-zinc-600">Nenhum horário livre neste dia.</p>
                ))}

              <label className="mt-4 flex items-center gap-2 text-sm font-medium text-zinc-800">
                <input
                  type="checkbox"
                  checked={custom}
                  onChange={(e) => {
                    setCustom(e.target.checked)
                    setTime(null)
                  }}
                  className="size-5 accent-zinc-900"
                />
                Outro horário (encaixe)
              </label>
              {custom && (
                <div className="mt-2">
                  <TextField
                    label="Horário"
                    type="time"
                    value={customTime}
                    onChange={(e) => setCustomTime(e.target.value)}
                  />
                  <p className="mt-1 text-xs text-zinc-500">
                    Pode ser fora do expediente, desde que não fique por cima de outro agendamento de {professional.name}.
                  </p>
                </div>
              )}
            </div>
          </Step>
        )}

        {ready && professional && finalTime && (
          <Step number={5} title="Confirmação">
            <dl className="space-y-2 text-sm">
              <Row label="Cliente">
                {name.trim()} · {formatPhone(phoneDigits)}
                {!account && <span className="block text-xs text-zinc-500">Sem conta no Kortakí</span>}
              </Row>
              <Row label="Serviços">
                <ul>
                  {chosen.map((s) => (
                    <li key={s.id} className="flex justify-between gap-3">
                      <span>{s.name}</span>
                      {planOf(s.id) ? (
                        <span className="text-right">
                          <span className="text-zinc-400 line-through">{formatPrice(s.priceCents)}</span> R$ 0,00
                          <span className="block text-xs text-emerald-700">No plano · {planOf(s.id)}</span>
                        </span>
                      ) : (
                        <span>{formatPrice(s.priceCents)}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </Row>
              <Row label="Profissional">{professional.name}</Row>
              <Row label="Horário">
                <span className="first-letter:uppercase">{formatDayLong(day)}</span>, às {finalTime}
                {custom && <span className="block text-xs text-zinc-500">Encaixe · {formatDuration(duration)}</span>}
              </Row>
              <Row label="Valor">
                <span className="font-semibold text-zinc-900">{formatPrice(totalCents)}</span>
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

function Step({ number, title, detail, children }: { number: number; title: string; detail?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-4 ring-1 ring-zinc-200">
      <h2 className="mb-3 flex items-center gap-2 font-semibold text-zinc-900">
        <span className="flex size-6 items-center justify-center rounded-full bg-zinc-900 text-xs text-white" aria-hidden>
          {number}
        </span>
        {title}
        {detail && <span className="text-sm font-normal text-zinc-500">· {detail}</span>}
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
        selected ? 'bg-zinc-900 text-white ring-zinc-900' : 'bg-white text-zinc-900 ring-zinc-200 hover:ring-zinc-900'
      }`}
    >
      {children}
    </button>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 text-zinc-500">{label}</dt>
      <dd className="min-w-0 flex-1 text-zinc-900">{children}</dd>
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
      <CalendarCheck className="size-12 text-emerald-600" aria-hidden />
      <h1 className="mt-4 text-2xl font-semibold text-zinc-900">Agendamento criado</h1>
      <p className="mt-2 text-zinc-600">
        {a.client.name} · <span className="first-letter:uppercase">{formatDayLong(day)}</span>, às{' '}
        {timeInZone(a.startsAt, e.timezone)} com {a.professional.name}
      </p>
      <p className="mt-1 text-sm text-zinc-500">A pagar no local: {formatPrice(a.payAtPlaceCents)}</p>

      <div className="mt-8 w-full space-y-3">
        {a.client.phone && (
          <a
            href={whatsappConfirmationLink(a.client.phone, message)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 font-semibold text-white hover:bg-emerald-700"
          >
            <BrandIcon brand="whatsapp" className="size-5" />
            Enviar confirmação no WhatsApp
          </a>
        )}
        <Link
          to={`/painel/agenda${day !== todayHere() ? `?dia=${day}` : ''}`}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-white font-semibold text-zinc-900 ring-1 ring-zinc-300 hover:bg-zinc-50"
        >
          Voltar para a agenda
        </Link>
      </div>
    </div>
  )
}
