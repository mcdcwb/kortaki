/** "80000000" -> "80000-000" while the user types. */
export function formatZipCode(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8)
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits
}

/**
 * Keeps a link (slug) valid while the user types:
 * "Barbearia do Zé" -> "barbearia-do-ze"
 */
export function formatSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-/, '')
    .slice(0, 50)
}

/** Today's date, e.g. "segunda-feira, 30 de novembro" */
export function formatLongDate(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(date)
}

export const BRAZILIAN_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]

const priceFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 4500 (cents) -> "R$ 45,00" */
export function formatPrice(cents: number): string {
  return priceFormatter.format(cents / 100)
}

/**
 * Price field that fills from the right, like a card machine:
 * typing 4, 5, 0, 0 shows "R$ 45,00". Returns the value in cents.
 */
export function parsePriceInput(value: string): number {
  const digits = value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 7) // up to R$ 99.999,99
  return digits ? Number(digits) : 0
}

/** 30 -> "30 min", 60 -> "1h", 90 -> "1h 30min" */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}min`
}

// ─── Days as "2026-12-08" (the establishment's calendar day) ──

/** Reads "2026-12-08" at noon UTC, so the day never shifts with the phone's time zone. */
function dayToDate(day: string): Date {
  return new Date(`${day}T12:00:00Z`)
}

const dayFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', ...options })

const longDay = dayFormat({ weekday: 'long', day: 'numeric', month: 'long' })
const shortWeekday = dayFormat({ weekday: 'short' })
const shortMonth = dayFormat({ month: 'short' })

/** "2026-12-08" -> "terça-feira, 8 de dezembro" */
export function formatDayLong(day: string): string {
  return longDay.format(dayToDate(day))
}

/** "2026-12-08" -> { weekday: "ter", day: 8, month: "dez" } */
export function dayParts(day: string) {
  const date = dayToDate(day)
  return {
    weekday: shortWeekday.format(date).replace('.', ''),
    day: date.getUTCDate(),
    month: shortMonth.format(date).replace('.', ''),
  }
}

/** 0 = Sunday ... 6 = Saturday */
export function weekdayOfDay(day: string): number {
  return dayToDate(day).getUTCDay()
}

/** All days from first to last: ["2026-12-07", "2026-12-08", ...] */
export function daysBetween(first: string, last: string): string[] {
  const days: string[] = []
  const date = dayToDate(first)
  while (date.toISOString().slice(0, 10) <= last) {
    days.push(date.toISOString().slice(0, 10))
    date.setUTCDate(date.getUTCDate() + 1)
  }
  return days
}

/** "2026-12-08" + 1 -> "2026-12-09" */
export function shiftDay(day: string, days: number): string {
  const date = dayToDate(day)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

// ─── Moments from the API (UTC), shown in the establishment's time zone ──

/** "2026-12-08T12:00:00.000Z" in São Paulo -> "2026-12-08" */
export function dayInZone(iso: string, timeZone: string): string {
  // "sv" (Swedish) writes dates as 2026-12-08
  return new Intl.DateTimeFormat('sv', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(iso),
  )
}

/** "2026-12-08T12:00:00.000Z" in São Paulo -> "09:00" */
export function timeInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    new Date(iso),
  )
}
