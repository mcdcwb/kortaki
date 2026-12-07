// Dates and times in the establishment's time zone (e.g. "America/Sao_Paulo"),
// not the server's. Uses only Intl, which comes with Node.
//
// Formats used here:
//   date: "2026-12-10"   time: "09:30"

/** How many minutes the zone is ahead of UTC at that moment (São Paulo: -180). */
function offsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at)
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return Math.round((asUtc - at.getTime()) / 60_000)
}

/** "2026-12-10" + "09:30" in the zone -> the exact moment (Date, in UTC). */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const asIfUtc = Date.UTC(year, month - 1, day, hour, minute)

  // Guess with the offset at that moment, then correct once (daylight saving changes)
  const first = asIfUtc - offsetMinutes(new Date(asIfUtc), timeZone) * 60_000
  const second = asIfUtc - offsetMinutes(new Date(first), timeZone) * 60_000
  return new Date(second)
}

/** Today's date and the minutes since midnight, in the zone. */
export function nowInZone(now: Date, timeZone: string): { date: string; minutes: number } {
  const local = new Date(now.getTime() + offsetMinutes(now, timeZone) * 60_000)
  return {
    date: local.toISOString().slice(0, 10),
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
  }
}

/** "2026-12-10" + 3 -> "2026-12-13" */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** 0 = Sunday ... 6 = Saturday */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

/** True for a real date like "2026-02-28" (false for "2026-02-30"). */
export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const d = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date
}

/** "09:30" -> 570 */
export function timeToMinutes(time: string): number {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

/** 570 -> "09:30" */
export function minutesToTime(minutes: number): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, '0')
  const m = String(minutes % 60).padStart(2, '0')
  return `${h}:${m}`
}
