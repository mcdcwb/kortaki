import { prisma } from './prisma.js'

export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] // 0 = Sunday ... 6 = Saturday

export type BusinessDay = {
  weekday: number
  open: boolean
  opensAt: string | null
  closesAt: string | null
  breakStartsAt: string | null
  breakEndsAt: string | null
}

/** Always returns the 7 days. A day not saved in the database is closed. */
export async function readWeek(establishmentId: string): Promise<BusinessDay[]> {
  const rows = await prisma.businessHour.findMany({ where: { establishmentId } })

  return WEEKDAYS.map((weekday) => {
    const row = rows.find((r) => r.weekday === weekday)
    return {
      weekday,
      open: Boolean(row),
      opensAt: row?.opensAt ?? null,
      closesAt: row?.closesAt ?? null,
      breakStartsAt: row?.breakStartsAt ?? null,
      breakEndsAt: row?.breakEndsAt ?? null,
    }
  })
}
