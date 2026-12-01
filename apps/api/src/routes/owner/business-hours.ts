import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { timeField } from '../../lib/validation.js'
import { getEstablishmentId } from '../../middlewares/owner.js'

export const businessHoursRouter = Router()

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] // 0 = Sunday ... 6 = Saturday

const daySchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    open: z.boolean({ error: 'Informe se abre neste dia' }),
    opensAt: timeField.nullish(),
    closesAt: timeField.nullish(),
    breakStartsAt: timeField.nullish(),
    breakEndsAt: timeField.nullish(),
  })
  .superRefine((day, ctx) => {
    if (!day.open) return

    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })

    if (!day.opensAt) issue('opensAt', 'Informe a abertura')
    if (!day.closesAt) issue('closesAt', 'Informe o fechamento')
    if (!day.opensAt || !day.closesAt) return

    // "HH:mm" text can be compared directly: "09:00" < "18:00"
    if (day.closesAt <= day.opensAt) {
      issue('closesAt', 'O fechamento precisa ser depois da abertura')
      return
    }

    const hasBreakStart = Boolean(day.breakStartsAt)
    const hasBreakEnd = Boolean(day.breakEndsAt)
    if (hasBreakStart !== hasBreakEnd) {
      issue(hasBreakStart ? 'breakEndsAt' : 'breakStartsAt', 'Informe o início e o fim do intervalo')
      return
    }
    if (!day.breakStartsAt || !day.breakEndsAt) return

    if (day.breakEndsAt <= day.breakStartsAt) {
      issue('breakEndsAt', 'O fim do intervalo precisa ser depois do início')
    } else if (day.breakStartsAt <= day.opensAt || day.breakEndsAt >= day.closesAt) {
      issue('breakStartsAt', 'O intervalo precisa ficar dentro do horário de funcionamento')
    }
  })

const weekSchema = z.object({
  days: z
    .array(daySchema, { error: 'Informe os dias da semana' })
    .length(7, 'Informe os 7 dias da semana')
    .refine(
      (days) => WEEKDAYS.every((weekday) => days.some((d) => d.weekday === weekday)),
      'Informe os 7 dias da semana',
    ),
})

type DayResponse = {
  weekday: number
  open: boolean
  opensAt: string | null
  closesAt: string | null
  breakStartsAt: string | null
  breakEndsAt: string | null
}

/** Always returns the 7 days. A day not saved in the database is closed. */
async function readWeek(establishmentId: string): Promise<DayResponse[]> {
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

businessHoursRouter.get('/', async (req, res) => {
  res.json({ days: await readWeek(getEstablishmentId(req)) })
})

/** Saves the whole week at once. */
businessHoursRouter.put('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { days } = weekSchema.parse(req.body)

  const openDays = days.filter((day) => day.open)

  await prisma.$transaction([
    prisma.businessHour.deleteMany({ where: { establishmentId } }),
    prisma.businessHour.createMany({
      data: openDays.map((day) => ({
        establishmentId,
        weekday: day.weekday,
        opensAt: day.opensAt!,
        closesAt: day.closesAt!,
        breakStartsAt: day.breakStartsAt ?? null,
        breakEndsAt: day.breakEndsAt ?? null,
      })),
    }),
  ])

  res.json({ days: await readWeek(establishmentId) })
})
