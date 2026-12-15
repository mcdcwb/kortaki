import { fullAddress, type PlaceAddress } from '../lib/address'
import { formatDayLong, timeInZone, dayInZone } from '../lib/format'
import { joinServiceNames } from '../lib/services'

// "Enviar confirmação no WhatsApp", after the owner books a time for a client.

type Confirmation = {
  clientName: string
  establishmentName: string
  startsAt: string
  timezone: string
  serviceNames: string[]
  professionalName: string
  address: PlaceAddress
}

/** The ready message: business, day, time, services, professional and address. */
export function confirmationMessage(c: Confirmation): string {
  const firstName = c.clientName.trim().split(/\s+/)[0]
  const day = formatDayLong(dayInZone(c.startsAt, c.timezone))
  const address = fullAddress(c.address)
  return [
    `Olá, ${firstName}! Seu horário em ${c.establishmentName} está confirmado.`,
    '',
    `📅 ${day[0].toUpperCase()}${day.slice(1)}, às ${timeInZone(c.startsAt, c.timezone)}`,
    `✂️ ${joinServiceNames(c.serviceNames)}`,
    `👤 Com ${c.professionalName}`,
    ...(address ? [`📍 ${address}`] : []),
    '',
    'Até lá!',
  ].join('\n')
}

/** WhatsApp with the message ready, to the client's mobile (Brazil, +55). */
export function whatsappConfirmationLink(phone: string, message: string): string {
  return `https://wa.me/55${phone.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`
}
