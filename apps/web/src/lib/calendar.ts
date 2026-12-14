// "Adicionar à agenda": the booking as a calendar event.

export type CalendarEvent = {
  startsAt: string
  endsAt: string
  serviceName: string
  professionalName: string
  establishment: { name: string; address: string | null; city: string | null; state: string | null }
}

/** "Rua X, 100, Curitiba - PR" */
export function eventLocation(e: CalendarEvent['establishment']): string {
  return [e.address, [e.city, e.state].filter(Boolean).join(' - ')].filter(Boolean).join(', ')
}

/** "2026-12-10T13:00:00.000Z" -> "20261210T130000Z" (the format Google Agenda wants) */
const googleDate = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/** Opens Google Agenda with the event already filled in; the user only taps "Salvar". */
export function googleCalendarLink(event: CalendarEvent): string {
  const location = eventLocation(event.establishment)
  const details = [
    `Serviço: ${event.serviceName}`,
    `Profissional: ${event.professionalName}`,
    `Estabelecimento: ${event.establishment.name}`,
    location && `Endereço: ${location}`,
  ]
    .filter(Boolean)
    .join('\n')

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${event.serviceName} com ${event.professionalName} - ${event.establishment.name}`,
    dates: `${googleDate(event.startsAt)}/${googleDate(event.endsAt)}`,
    details,
    location,
  })
  return `https://calendar.google.com/calendar/render?${params}`
}
