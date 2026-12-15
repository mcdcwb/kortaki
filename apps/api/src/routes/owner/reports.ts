import { Router } from 'express'
import { z } from 'zod'
import { HttpError } from '../../lib/http-error.js'
import { prisma } from '../../lib/prisma.js'
import { buildReport, MAX_CUSTOM_DAYS, PERIODS, resolvePeriod, windowOf } from '../../lib/reports.js'
import { addDays, isValidDate, nowInZone } from '../../lib/timezone.js'
import { getEstablishmentId } from '../../middlewares/owner.js'

/** "Resumo": the owner's results. Only the owner's own establishment (from the login). */
export const ownerReportsRouter = Router()

const dateField = z
  .string({ error: 'Escolha a data' })
  .refine(isValidDate, 'Data inválida')

const querySchema = z.discriminatedUnion('period', [
  z.object({ period: z.enum(PERIODS.filter((p) => p !== 'custom') as ['today', 'week', 'month', 'last-month']) }),
  z.object({ period: z.literal('custom'), from: dateField, to: dateField }),
])

ownerReportsRouter.get('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const parsed = querySchema.safeParse({ period: 'month', ...req.query })
  if (!parsed.success) throw new HttpError(400, 'Período inválido')
  const query = parsed.data
  const custom = query.period === 'custom' ? { from: query.from, to: query.to } : undefined
  if (custom) {
    if (custom.from > custom.to) throw new HttpError(400, 'A data inicial precisa ser antes da final')
    if (addDays(custom.from, MAX_CUSTOM_DAYS - 1) < custom.to) {
      throw new HttpError(400, `Escolha um período de até ${MAX_CUSTOM_DAYS} dias`)
    }
  }

  const { timezone } = await prisma.establishment.findUniqueOrThrow({
    where: { id: establishmentId },
    select: { timezone: true },
  })
  const now = new Date()
  // Reads from the start of the previous period to the end of this one
  const period = resolvePeriod(query.period, nowInZone(now, timezone).date, custom)
  const from = windowOf(period.previous, timezone).start
  const to = windowOf(period.range, timezone).end

  const [appointments, payments, services, professionals] = await Promise.all([
    prisma.appointment.findMany({
      where: { establishmentId, startsAt: { gte: from, lt: to } },
      select: {
        status: true,
        startsAt: true,
        endsAt: true,
        professionalId: true,
        services: { select: { serviceId: true, priceCents: true, subscriptionId: true } },
      },
    }),
    prisma.planPayment.findMany({
      where: { establishmentId, paidAt: { gte: from, lt: to } },
      select: { amountCents: true, paidAt: true },
    }),
    prisma.service.findMany({ where: { establishmentId }, select: { id: true, name: true } }),
    prisma.professional.findMany({ where: { establishmentId }, select: { id: true, name: true, active: true } }),
  ])

  res.json(
    buildReport({
      key: query.period,
      custom,
      now,
      timeZone: timezone,
      appointments,
      payments,
      services,
      professionals,
    }),
  )
})
