import { fullAddress } from './address.js'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '../env.js'
import { joinServiceNames } from './appointment-services.js'

// "Adicionar à agenda" > "Outras agendas": an .ics file (the standard format
// that Apple Calendar, Outlook, Samsung Calendar... open), with alerts
// 1 day before and 2 hours before.
//
// The link carries a signature made with the server's secret, so nobody can
// open someone else's booking just by changing the id in the address.

function signature(appointmentId: string): string {
  return createHmac('sha256', env.JWT_SECRET).update(`calendar:${appointmentId}`).digest('base64url').slice(0, 32)
}

export function isValidCalendarSignature(appointmentId: string, received: string): boolean {
  const expected = Buffer.from(signature(appointmentId))
  const got = Buffer.from(received)
  return expected.length === got.length && timingSafeEqual(expected, got)
}

/** Path of the booking's .ics file in the API (the front adds the API address). */
export function calendarPath(appointmentId: string): string {
  return `/calendar/${appointmentId}.ics?sig=${signature(appointmentId)}`
}

export type CalendarEvent = {
  id: string
  startsAt: Date
  endsAt: Date
  /** Every service of the booking (one event for all of them) */
  serviceNames: string[]
  professional: { name: string }
  establishment: {
    name: string
    street: string | null
    number: string | null
    complement: string | null
    neighborhood: string | null
    city: string | null
    state: string | null
  }
}

/** "Rua X, 100 - Sala 2, Centro, Curitiba - PR" (the whole address, so the map finds the place) */
export function eventLocation(e: CalendarEvent['establishment']): string {
  return fullAddress(e)
}

/** 2026-12-10T13:00:00Z -> "20261210T130000Z" */
const icsDate = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/** Commas, semicolons, backslashes and line breaks need escaping in .ics text. */
const icsText = (text: string) =>
  text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** Lines longer than 75 bytes continue on the next line, starting with a space (rule of the format). */
function fold(line: string): string {
  const parts: string[] = []
  let current = ''
  for (const char of line) {
    const limit = parts.length === 0 ? 75 : 74 // continuation lines start with a space
    if (Buffer.byteLength(current + char) > limit) {
      parts.push(current)
      current = char
    } else {
      current += char
    }
  }
  parts.push(current)
  return parts.join('\r\n ')
}

export function buildIcs(event: CalendarEvent, now = new Date()): string {
  const services = joinServiceNames(event.serviceNames)
  const title = `${services} com ${event.professional.name} - ${event.establishment.name}`
  const location = eventLocation(event.establishment)
  const description = [
    `${event.serviceNames.length > 1 ? 'Serviços' : 'Serviço'}: ${services}`,
    `Profissional: ${event.professional.name}`,
    `Estabelecimento: ${event.establishment.name}`,
    location && `Endereço: ${location}`,
  ]
    .filter(Boolean)
    .join('\n')

  const alarm = (trigger: string, text: string) => [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(text)}`,
    `TRIGGER:${trigger}`,
    'END:VALARM',
  ]

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kortaki//Agendamentos//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@kortaki`,
    `DTSTAMP:${icsDate(now)}`,
    `DTSTART:${icsDate(event.startsAt)}`,
    `DTEND:${icsDate(event.endsAt)}`,
    `SUMMARY:${icsText(title)}`,
    `DESCRIPTION:${icsText(description)}`,
    ...(location ? [`LOCATION:${icsText(location)}`] : []),
    ...alarm('-P1D', `Amanhã: ${title}`),
    ...alarm('-PT2H', `Daqui a 2 horas: ${title}`),
    'END:VEVENT',
    'END:VCALENDAR',
  ]

  return lines.map(fold).join('\r\n') + '\r\n'
}
