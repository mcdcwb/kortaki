import type { AppointmentStatus } from '../generated/prisma/client.js'
import { namesOf, serviceNamesSelect } from './appointment-services.js'
import { prisma } from './prisma.js'
import { sendPush, type PushMessage, type PushSender } from './push.js'
import { addDays, minutesToTime, nowInZone } from './timezone.js'

// Booking reminders: 1 day before and 2 hours before.
//
// cron-job.org calls POST /reminders/send every 5 minutes (docs/DEPLOY.md). Each call
// sends the reminders whose moment has arrived. A reminder is marked as sent
// in the database BEFORE being sent, so two calls at the same time never
// send the same one twice. Cancelled bookings never get reminders.

const HOUR = 60 * 60 * 1000

type Kind = 'day' | 'soon'

const RULES: Record<Kind, { before: number; field: 'dayReminderSentAt' | 'soonReminderSentAt' }> = {
  day: { before: 24 * HOUR, field: 'dayReminderSentAt' },
  soon: { before: 2 * HOUR, field: 'soonReminderSentAt' },
}

const ACTIVE: AppointmentStatus[] = ['PENDING', 'CONFIRMED']

/** At most this many bookings per call (the next call, 5 min later, sends the rest). */
const BATCH = 200

const appointmentSelect = {
  id: true,
  clientId: true,
  startsAt: true,
  services: serviceNamesSelect,
  professional: { select: { name: true } },
  establishment: { select: { name: true, timezone: true } },
} as const

/**
 * Bookings due for a reminder of this kind:
 * - "day": starts in 2 to 24 hours. Late? Once it's under 2 hours away, the
 *   "1 day before" is skipped (the "2 hours before" one goes instead).
 * - "soon": starts in up to 2 hours.
 * Only bookings that already existed at the reminder's moment (someone who
 * books for 1 hour from now doesn't need a reminder), whose client has
 * notifications on.
 */
function findDue(kind: Kind, now: Date) {
  const { before, field } = RULES[kind]
  const latestStart = new Date(now.getTime() + before)
  const earliestStart = kind === 'day' ? new Date(now.getTime() + RULES.soon.before) : now

  return prisma.appointment
    .findMany({
      where: {
        status: { in: ACTIVE },
        [field]: null,
        startsAt: { gt: earliestStart, lte: latestStart },
        // Only real accounts with a device (a client without login never gets reminders)
        client: { createdByEstablishmentId: null, pushSubscriptions: { some: {} } },
      },
      select: { ...appointmentSelect, createdAt: true },
      orderBy: { startsAt: 'asc' },
      take: BATCH,
    })
    .then((list) => list.filter((a) => a.createdAt.getTime() <= a.startsAt.getTime() - before))
}

type DueAppointment = Awaited<ReturnType<typeof findDue>>[number]

/** "hoje", "amanhã" or "sábado", in the business's time zone. */
function dayWord(startsAt: Date, now: Date, timeZone: string): string {
  const today = nowInZone(now, timeZone).date
  const day = nowInZone(startsAt, timeZone).date
  if (day === today) return 'hoje'
  if (day === addDays(today, 1)) return 'amanhã'
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone }).format(startsAt)
}

export function reminderMessage(kind: Kind, a: Omit<DueAppointment, 'createdAt' | 'clientId'>, now: Date): PushMessage {
  const { timezone } = a.establishment
  const time = minutesToTime(nowInZone(a.startsAt, timezone).minutes)
  const who = `Com ${a.professional.name}, em ${a.establishment.name}.`
  const what = namesOf(a.services)

  return {
    title:
      kind === 'day'
        ? `Lembrete: ${what} ${dayWord(a.startsAt, now, timezone)} às ${time}`
        : `Daqui a pouco: ${what} às ${time}`,
    body: kind === 'day' ? who : `${who} Até já!`,
    url: `/agendamentos#agendamento-${a.id}`,
    tag: `agendamento-${a.id}`,
  }
}

export type ReminderReport = { reminders: number; notifications: number; removedDevices: number }

/** Sends every reminder whose moment has arrived. */
export async function sendDueReminders(now = new Date(), send: PushSender = sendPush): Promise<ReminderReport> {
  const report: ReminderReport = { reminders: 0, notifications: 0, removedDevices: 0 }

  for (const kind of ['soon', 'day'] as const) {
    const { field } = RULES[kind]

    for (const appointment of await findDue(kind, now)) {
      // Mark as sent first. If another call got here first (or the booking
      // was cancelled in the meantime), nothing is updated and we skip it.
      const claimed = await prisma.appointment.updateMany({
        where: { id: appointment.id, [field]: null, status: { in: ACTIVE } },
        data: { [field]: now },
      })
      if (claimed.count === 0) continue
      report.reminders++

      const devices = await prisma.pushSubscription.findMany({ where: { userId: appointment.clientId } })
      const message = reminderMessage(kind, appointment, now)
      const ttlSeconds = (appointment.startsAt.getTime() - now.getTime()) / 1000 // useless after it starts

      const results = await Promise.all(
        devices.map((device) => send(device, message, { ttlSeconds, urgent: kind === 'soon' })),
      )

      const gone = devices.filter((_, i) => results[i] === 'gone').map((d) => d.id)
      if (gone.length) {
        await prisma.pushSubscription.deleteMany({ where: { id: { in: gone } } })
        report.removedDevices += gone.length
      }
      report.notifications += results.filter((r) => r === 'sent').length
    }
  }

  return report
}
