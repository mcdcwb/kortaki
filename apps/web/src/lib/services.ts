// Several services in the same booking (same rules as the API).

/** At most this many services in one booking. */
export const MAX_SERVICES_PER_BOOKING = 4

type Timed = { durationMinutes: number; cleanupMinutes: number }

/**
 * Time of the services booked together, in the business's list order:
 * the cleanup time only counts on the last one.
 */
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

/** One service of a booking, as the API sends it. */
export type AppointmentServiceLine = {
  id: string
  name: string
  priceCents: number
  /** Covered by this plan (not paid at the place); null = paid normally */
  planName: string | null
}

/** "Corte e Barba" from the services of a booking. */
export const namesOf = (services: { name: string }[]) => joinServiceNames(services.map((s) => s.name))

/** "Plano Prata" for a plan named "Prata" or "Plano Prata" (never "Plano Plano Prata"). */
export function planLabel(planName: string): string {
  const name = planName.trim()
  return /^plano\b/i.test(name) ? name : `Plano ${name}`
}
