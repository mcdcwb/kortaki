import { fullAddress } from '../lib/address'
import { MapPin, RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Avatar } from '../components/Avatar'
import { dayInZone, formatDayLong, formatPrice, timeInZone } from '../lib/format'
import { namesOf, planLabel } from '../lib/services'
import { EstablishmentLogo } from './EstablishmentLogo'
import type { AppointmentStatus, ClientAppointment } from './queries'

const STATUS: Record<AppointmentStatus, { label: string; className: string }> = {
  PENDING: { label: 'Realizado', className: 'bg-zinc-100 text-zinc-700' },
  CONFIRMED: { label: 'Realizado', className: 'bg-zinc-100 text-zinc-700' },
  COMPLETED: { label: 'Concluído', className: 'bg-emerald-50 text-emerald-700' },
  CANCELLED: { label: 'Cancelado', className: 'bg-red-50 text-red-700' },
  NO_SHOW: { label: 'Não compareceu', className: 'bg-amber-50 text-amber-800' },
}

type Props = {
  appointment: ClientAppointment
  /** History: shows the status and "Agendar de novo" */
  past?: boolean
  /** Extra buttons (e.g. "Cancelar") */
  actions?: ReactNode
}

export function AppointmentCard({ appointment: a, past, actions }: Props) {
  const tz = a.establishment.timezone
  const day = formatDayLong(dayInZone(a.startsAt, tz))
  const time = `${timeInZone(a.startsAt, tz)} – ${timeInZone(a.endsAt, tz)}`
  const place = fullAddress(a.establishment)
  const status = STATUS[a.status]

  // Same services and professional already chosen (the booking page ignores
  // them if they no longer exist)
  const againLink = `/${a.establishment.slug}/agendar?servicos=${a.services.map((s) => s.id).join(',')}&profissional=${a.professional.id}`
  const covered = a.services.filter((s) => s.planName)

  return (
    <article className="rounded-2xl bg-white p-4 ring-1 ring-zinc-200">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`font-semibold first-letter:uppercase ${past ? 'text-zinc-700' : 'text-zinc-900'}`}>{day}</p>
          <p className={`text-sm ${past ? 'text-zinc-500' : 'text-zinc-700'}`}>{time}</p>
        </div>
        {past && (
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${status.className}`}>
            {status.label}
          </span>
        )}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <Avatar name={a.professional.name} url={a.professional.avatarUrl} size="size-10" textSize="text-base" />
        <div className="min-w-0">
          <p className={a.status === 'CANCELLED' ? 'text-zinc-500 line-through' : 'text-zinc-900'}>
            {namesOf(a.services)} <span className="text-zinc-500">com {a.professional.name}</span>
          </p>
          {covered.length === a.services.length ? (
            <p className="text-sm font-medium text-emerald-700">Coberto pelo {planLabel(covered[0].planName!)}</p>
          ) : covered.length > 0 ? (
            <p className="text-sm text-zinc-500">
              <span className="font-medium text-emerald-700">
                {namesOf(covered)} pelo {planLabel(covered[0].planName!)}
              </span>{' '}
              · {formatPrice(a.payAtPlaceCents)} no local
            </p>
          ) : (
            <p className="text-sm text-zinc-500">{formatPrice(a.priceCents)}</p>
          )}
        </div>
      </div>

      <Link to={`/${a.establishment.slug}`} className="mt-3 flex items-center gap-3 border-t border-zinc-100 pt-3">
        <EstablishmentLogo name={a.establishment.name} logoUrl={a.establishment.logoUrl} size="size-9" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-zinc-900">{a.establishment.name}</p>
          {place && !past && (
            <p className="flex items-center gap-1 truncate text-sm text-zinc-500">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              {place}
            </p>
          )}
        </div>
      </Link>

      {(actions || past) && (
        <div className="mt-3 flex gap-2">
          {actions}
          {past && (
            <Link
              to={againLink}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-300 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
            >
              <RotateCcw className="size-4" aria-hidden />
              Agendar de novo
            </Link>
          )}
        </div>
      )}
    </article>
  )
}
