import { z } from 'zod'
import type { Prisma } from '../generated/prisma/client.js'

// Several services in the same booking (see CLAUDE.md, "Vários serviços").
// - Up to 4 different services, kept in the order of the business's list (by name).
// - Total time = sum of the durations, minus the cleanup time of every service
//   but the last one (cleaning up only happens once, at the end).
// - Each service keeps its own price and its own plan coverage.

export const MAX_SERVICES_PER_BOOKING = 4

/** Order of the business's list (the same as the public page). */
export const serviceListOrder = [{ name: 'asc' }, { id: 'asc' }] as const satisfies Prisma.ServiceOrderByWithRelationInput[]

type Timed = { durationMinutes: number; cleanupMinutes: number }

/** Time of the services booked together, already in the business's list order. */
export function totalDuration(services: Timed[]): number {
  return services.reduce(
    (total, service, i) => total + service.durationMinutes - (i < services.length - 1 ? service.cleanupMinutes : 0),
    0,
  )
}

/** "Corte", "Corte e Barba", "Corte, Barba e Sobrancelha". */
export function joinServiceNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`
}

/**
 * Fields of the chosen services: "serviceIds" (a list, or "a,b" in an address)
 * or, as before, a single "serviceId" (apps installed before this change still
 * send it). Use with chosenServices:
 * z.object({ ... }).extend(serviceChoiceFields).transform(chosenServices)
 */
export const serviceChoiceFields = {
  serviceIds: z
    .preprocess(
      (value) => (typeof value === 'string' ? value.split(',').filter(Boolean) : value),
      z
        .array(z.string({ error: 'Serviço inválido' }).min(1, 'Serviço inválido'), { error: 'Escolha o serviço' })
        .min(1, 'Escolha o serviço')
        .max(MAX_SERVICES_PER_BOOKING, `Escolha no máximo ${MAX_SERVICES_PER_BOOKING} serviços`)
        .refine((list) => new Set(list).size === list.length, 'O mesmo serviço foi escolhido duas vezes'),
    )
    .optional(),
  serviceId: z.string().min(1).optional(),
}

/** Turns serviceIds / serviceId into a single "serviceIds" list. */
export function chosenServices<T extends { serviceIds?: string[]; serviceId?: string }>(
  { serviceIds, serviceId, ...rest }: T,
  ctx: z.RefinementCtx,
) {
  const chosen = serviceIds ?? (serviceId ? [serviceId] : null)
  if (!chosen) {
    ctx.addIssue({ code: 'custom', path: ['serviceIds'], message: 'Escolha o serviço' })
    return z.NEVER
  }
  return { ...rest, serviceIds: chosen }
}

/** The services of a booking, as the screens show them. */
export const appointmentServicesSelect = {
  select: {
    priceCents: true,
    service: { select: { id: true, name: true } },
    subscription: { select: { plan: { select: { name: true } } } },
  },
  orderBy: { position: 'asc' },
} as const satisfies Prisma.Appointment$servicesArgs

/** Just the names, in order (reminders, calendar, reviews). */
export const serviceNamesSelect = {
  select: { service: { select: { name: true } } },
  orderBy: { position: 'asc' },
} as const satisfies Prisma.Appointment$servicesArgs

type ServiceRow = Prisma.AppointmentServiceGetPayload<typeof appointmentServicesSelect>

/**
 * Replaces the rows with what the screens need: each service (with the plan
 * that covers it, if any), the total and what's left to pay at the place.
 */
export function withServiceLines<T extends { services: ServiceRow[] }>({ services, ...appointment }: T) {
  const lines = services.map((row) => ({
    id: row.service.id,
    name: row.service.name,
    priceCents: row.priceCents,
    planName: row.subscription?.plan.name ?? null,
  }))
  return {
    ...appointment,
    services: lines,
    priceCents: lines.reduce((sum, line) => sum + line.priceCents, 0),
    payAtPlaceCents: lines.reduce((sum, line) => sum + (line.planName ? 0 : line.priceCents), 0),
  }
}

/** "Corte e Barba" from the rows of serviceNamesSelect. */
export const namesOf = (rows: { service: { name: string } }[]) => joinServiceNames(rows.map((row) => row.service.name))
