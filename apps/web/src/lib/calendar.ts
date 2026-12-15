import { fullAddress, type PlaceAddress } from './address'
import { joinServiceNames } from './services'

// "Adicionar à agenda": the booking as a calendar event.

export type CalendarEvent = {
  startsAt: string
  endsAt: string
  /** Every service of the booking (one event for all of them) */
  serviceNames: string[]
  professionalName: string
  establishment: PlaceAddress & { name: string }
}

/** "Rua X, 100 - Sala 2, Centro, Curitiba - PR" (the whole address, so the map finds the place) */
export function eventLocation(e: CalendarEvent['establishment']): string {
  return fullAddress(e)
}

/** "2026-12-10T13:00:00.000Z" -> "20261210T130000Z" (the format Google Agenda wants) */
const googleDate = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/** Opens Google Agenda with the event already filled in; the user only taps "Salvar". */
export function googleCalendarLink(event: CalendarEvent): string {
  const location = eventLocation(event.establishment)
  const services = joinServiceNames(event.serviceNames)
  const details = [
    `${event.serviceNames.length > 1 ? 'Serviços' : 'Serviço'}: ${services}`,
    `Profissional: ${event.professionalName}`,
    `Estabelecimento: ${event.establishment.name}`,
    location && `Endereço: ${location}`,
  ]
    .filter(Boolean)
    .join('\n')

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${services} com ${event.professionalName} - ${event.establishment.name}`,
    dates: `${googleDate(event.startsAt)}/${googleDate(event.endsAt)}`,
    details,
    location,
  })
  return `https://calendar.google.com/calendar/render?${params}`
}
