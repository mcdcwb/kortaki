import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppointmentStatus } from '../src/generated/prisma/client.js'
import { prisma } from '../src/lib/prisma.js'
import { setStripeApi } from '../src/lib/stripe.js'
import { api, bearer, createBusinessWithTeam, createClient } from './helpers.js'
import { createStripeFake, sendStripeEvent, stripeSubscription } from './stripe-fake.js'

// "Agora": quarta-feira, 16/12/2026, 12:00 em São Paulo (15:00 UTC).
const NOW = new Date('2026-12-16T15:00:00Z')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  vi.useRealTimers()
  setStripeApi()
})

type Business = Awaited<ReturnType<typeof createBusinessWithTeam>>

async function setup() {
  const biz = await createBusinessWithTeam()
  const establishment = await prisma.establishment.findUniqueOrThrow({ where: { slug: biz.slug } })
  const barba = (
    await api()
      .post('/owner/services')
      .set(biz.auth)
      .send({ name: 'Barba', priceCents: 3000, durationMinutes: 30, professionalIds: [biz.ze, biz.ana] })
      .expect(201)
  ).body.service.id as string
  const client = await createClient()
  const plan = await prisma.plan.create({ data: { establishmentId: establishment.id, name: 'Plano', priceCents: 7990 } })
  const subscription = await prisma.subscription.create({
    data: {
      planId: plan.id,
      clientId: client.user.id,
      establishmentId: establishment.id,
      status: 'ACTIVE',
      stripeSubscriptionId: `sub_${establishment.id}`,
      priceCents: 9990,
      currentPeriodStart: new Date('2026-12-01T03:00:00Z'),
      currentPeriodEnd: new Date('2027-01-01T03:00:00Z'),
    },
  })
  return { biz, establishmentId: establishment.id, barba, client, subscriptionId: subscription.id }
}

type Ctx = Awaited<ReturnType<typeof setup>>

/** A booking straight in the database: "local" is São Paulo time; 30 min per service. */
async function appointment(
  ctx: Ctx,
  local: string,
  services: { serviceId: string; priceCents: number; plan?: boolean }[],
  status: AppointmentStatus = 'CONFIRMED',
  professional: 'ze' | 'ana' = 'ze',
) {
  const startsAt = new Date(`${local}:00-03:00`)
  return prisma.appointment.create({
    data: {
      establishmentId: ctx.establishmentId,
      clientId: ctx.client.user.id,
      professionalId: ctx.biz[professional],
      startsAt,
      endsAt: new Date(startsAt.getTime() + services.length * 30 * 60_000),
      status,
      services: {
        create: services.map((s, i) => ({
          serviceId: s.serviceId,
          position: i + 1,
          priceCents: s.priceCents,
          subscriptionId: s.plan ? ctx.subscriptionId : null,
        })),
      },
    },
  })
}

const payment = (ctx: Ctx, paidAt: string, amountCents: number) =>
  prisma.planPayment.create({
    data: {
      establishmentId: ctx.establishmentId,
      subscriptionId: ctx.subscriptionId,
      stripeInvoiceId: `in_${paidAt}_${amountCents}_${ctx.establishmentId}`,
      amountCents,
      paidAt: new Date(paidAt),
    },
  })

const report = async (biz: Business, query: Record<string, string>) =>
  (await api().get('/owner/reports').query(query).set(biz.auth).expect(200)).body

/** The month of December with one booking of each kind. */
async function december(ctx: Ctx) {
  const corte = { serviceId: ctx.biz.corte, priceCents: 4500 }
  const barba = { serviceId: ctx.barba, priceCents: 3000 }
  // Passou e ninguém marcou: conta como atendido
  await appointment(ctx, '2026-12-02T10:00', [corte])
  // Dois serviços: um atendimento só, 4500 + 3000
  await appointment(ctx, '2026-12-03T10:00', [corte, barba], 'COMPLETED', 'ana')
  // Faltou e cancelado: não contam
  await appointment(ctx, '2026-12-04T10:00', [corte], 'NO_SHOW')
  await appointment(ctx, '2026-12-05T10:00', [corte], 'CANCELLED')
  // Coberto pelo plano: atendimento, mas R$ 0,00
  await appointment(ctx, '2026-12-07T10:00', [{ ...corte, plan: true }], 'COMPLETED')
  // Futuros: entram só no "Previsto" (o cancelado nem nele)
  await appointment(ctx, '2026-12-18T10:00', [corte])
  await appointment(ctx, '2026-12-19T10:00', [{ ...corte, plan: true }, barba])
  await appointment(ctx, '2026-12-21T10:00', [corte], 'CANCELLED')
  await payment(ctx, '2026-12-01T12:00:00Z', 7990)
}

describe('Resumo do dono: números do período', () => {
  it('faturamento, atendimentos, ticket médio, cancelamentos e faltas do mês', async () => {
    const ctx = await setup()
    await december(ctx)
    // O preço de hoje não muda o que já foi agendado
    await api().patch(`/owner/services/${ctx.biz.corte}`).set(ctx.biz.auth).send({ priceCents: 9999 }).expect(200)

    const body = await report(ctx.biz, { period: 'month' })
    expect(body.period).toMatchObject({ key: 'month', from: '2026-12-01', to: '2026-12-31' })
    expect(body.totals).toEqual({
      servicesCents: 12000, // 4500 + (4500 + 3000); o do plano vale 0
      plansCents: 7990,
      totalCents: 19990,
      attended: 3,
      paidAttended: 2,
      averageTicketCents: 6000, // 12000 ÷ 2 atendimentos pagos
      cancelled: 1,
      noShows: 1,
    })
    // Previsto: só os futuros não cancelados, só o que é pago no local; fora do total
    expect(body.forecast).toEqual({ servicesCents: 4500 + 3000, appointments: 2 })
  })

  it('cada serviço conta separado em "Serviços mais feitos", o do plano a R$ 0,00', async () => {
    const ctx = await setup()
    await december(ctx)
    const { services, professionals } = await report(ctx.biz, { period: 'month' })
    expect(services).toEqual([
      { id: ctx.biz.corte, name: 'Corte', count: 3, coveredByPlan: 1, revenueCents: 9000 },
      { id: ctx.barba, name: 'Barba', count: 1, coveredByPlan: 0, revenueCents: 3000 },
    ])
    expect(professionals).toEqual([
      { id: ctx.biz.ana, name: 'Ana', attended: 1, revenueCents: 7500 },
      { id: ctx.biz.ze, name: 'Zé', attended: 2, revenueCents: 4500 },
    ])
  })

  it('compara com o mesmo trecho do período anterior', async () => {
    const ctx = await setup()
    await december(ctx)
    // Novembro até o mesmo ponto (dia 16, meio-dia): 6000 em serviços e 5000 em planos
    await appointment(ctx, '2026-11-05T10:00', [{ serviceId: ctx.biz.corte, priceCents: 6000 }], 'COMPLETED')
    await payment(ctx, '2026-11-03T12:00:00Z', 5000)
    // Depois do mesmo ponto: fica de fora da comparação
    await appointment(ctx, '2026-11-25T10:00', [{ serviceId: ctx.biz.corte, priceCents: 9000 }], 'COMPLETED')

    const body = await report(ctx.biz, { period: 'month' })
    expect(body.period.comparison).toBe('em relação ao mês passado')
    expect(body.previous).toMatchObject({ servicesCents: 6000, plansCents: 5000, totalCents: 11000, attended: 1 })
    expect(body.changes).toMatchObject({
      servicesCents: 100, // 12000 contra 6000
      plansCents: 60, // 7990 contra 5000
      totalCents: 82, // 19990 contra 11000
      attended: 200,
      noShows: null, // nada antes para comparar
    })

    // Mês passado (novembro inteiro) contra outubro: sem nada em outubro
    const last = await report(ctx.biz, { period: 'last-month' })
    expect(last.period).toMatchObject({ from: '2026-11-01', to: '2026-11-30', comparison: 'em relação ao mês retrasado' })
    expect(last.totals.servicesCents).toBe(15000)
    expect(last.changes.servicesCents).toBeNull()
  })

  it('Hoje, Esta semana e Personalizado: datas, comparação e "Previsto"', async () => {
    const ctx = await setup()
    await december(ctx)

    const today = await report(ctx.biz, { period: 'today' })
    expect(today.period).toMatchObject({ from: '2026-12-16', to: '2026-12-16', comparison: 'em relação a ontem' })
    expect(today.forecast).toEqual({ servicesCents: 0, appointments: 0 })

    const week = await report(ctx.biz, { period: 'week' })
    expect(week.period).toMatchObject({
      from: '2026-12-14',
      to: '2026-12-20',
      comparison: 'em relação à semana passada',
      previous: { from: '2026-12-07', to: '2026-12-13' },
    })
    expect(week.forecast).toEqual({ servicesCents: 7500, appointments: 2 })
    // Semana passada até o mesmo ponto (quarta, meio-dia): o atendimento de segunda, pelo plano
    expect(week.previous).toMatchObject({ attended: 1, servicesCents: 0 })

    // Tudo no passado: sem "Previsto"
    const past = await report(ctx.biz, { period: 'custom', from: '2026-12-01', to: '2026-12-10' })
    expect(past.forecast).toBeNull()
    expect(past.period.comparison).toBe('em relação aos 10 dias anteriores')
    expect(past.totals.attended).toBe(3)
    expect((await report(ctx.biz, { period: 'last-month' })).forecast).toBeNull()

    // Personalizado que passa de hoje: com "Previsto"
    const ahead = await report(ctx.biz, { period: 'custom', from: '2026-12-15', to: '2026-12-31' })
    expect(ahead.forecast).toEqual({ servicesCents: 7500, appointments: 2 })
  })

  it('gráfico por dia até hoje, ou por mês em períodos maiores que 2 meses', async () => {
    const ctx = await setup()
    await december(ctx)

    const month = await report(ctx.biz, { period: 'month' })
    expect(month.chart.groupBy).toBe('day')
    expect(month.chart.points).toHaveLength(16) // 01 a 16/12
    expect(month.chart.points[0]).toEqual({ date: '2026-12-01', servicesCents: 0, plansCents: 7990, totalCents: 7990 })
    expect(month.chart.points[2]).toMatchObject({ date: '2026-12-03', servicesCents: 7500 })

    const long = await report(ctx.biz, { period: 'custom', from: '2026-09-01', to: '2026-12-31' })
    expect(long.chart.groupBy).toBe('month')
    expect(long.chart.points.map((p: { date: string }) => p.date)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12'])
    expect(long.chart.points[3]).toMatchObject({ servicesCents: 12000, plansCents: 7990 })
  })

  it('horários e dias da semana com mais movimento (só atendidos)', async () => {
    const ctx = await setup()
    await december(ctx)
    await appointment(ctx, '2026-12-09T15:30', [{ serviceId: ctx.biz.corte, priceCents: 4500 }], 'COMPLETED')

    const { busiest } = await report(ctx.biz, { period: 'month' })
    expect(busiest.byHour).toEqual([
      { hour: 10, attended: 3 },
      { hour: 11, attended: 0 },
      { hour: 12, attended: 0 },
      { hour: 13, attended: 0 },
      { hour: 14, attended: 0 },
      { hour: 15, attended: 1 },
    ])
    const day = (label: string) => busiest.byWeekday.find((d: { label: string }) => d.label === label).attended
    expect(busiest.byWeekday[0].label).toBe('Seg')
    expect(day('Qua')).toBe(2) // 02/12 e 09/12
    expect(day('Qui')).toBe(1) // 03/12
    expect(day('Sex')).toBe(0) // 04/12 faltou
    expect(day('Seg')).toBe(1) // 07/12
  })

  it('"Não compareceu" marcado depois sai do atendimento e do faturamento', async () => {
    const ctx = await setup()
    const a = await appointment(ctx, '2026-12-15T10:00', [{ serviceId: ctx.biz.corte, priceCents: 4500 }])
    expect((await report(ctx.biz, { period: 'week' })).totals).toMatchObject({ attended: 1, servicesCents: 4500 })

    await api().patch(`/owner/appointments/${a.id}`).set(ctx.biz.auth).send({ status: 'NO_SHOW' }).expect(200)
    expect((await report(ctx.biz, { period: 'week' })).totals).toMatchObject({ attended: 0, servicesCents: 0, noShows: 1 })

    // Desfazer: volta a contar
    await api().patch(`/owner/appointments/${a.id}`).set(ctx.biz.auth).send({ status: 'COMPLETED' }).expect(200)
    expect((await report(ctx.biz, { period: 'week' })).totals).toMatchObject({ attended: 1, servicesCents: 4500 })
  })
})

describe('Resumo do dono: segurança e validação', () => {
  it('cada dono só vê o próprio estabelecimento', async () => {
    const ctx = await setup()
    await december(ctx)
    const other = await createBusinessWithTeam('Salão da Ana')

    const body = await report(other, { period: 'month', establishmentId: ctx.establishmentId })
    expect(body.totals).toMatchObject({ totalCents: 0, attended: 0, cancelled: 0 })
    expect(body.services).toEqual([])
    expect(body.professionals.map((p: { name: string }) => p.name).sort()).toEqual(['Ana', 'Zé'])
    expect(body.professionals.every((p: { id: string }) => p.id !== ctx.biz.ze && p.id !== ctx.biz.ana)).toBe(true)

    // Cliente e visitante não entram
    await api().get('/owner/reports').set(bearer(ctx.client.token)).expect(403)
    await api().get('/owner/reports').expect(401)
  })

  it('período inválido', async () => {
    const { biz } = await setup()
    const bad = (query: Record<string, string>) => api().get('/owner/reports').query(query).set(biz.auth).expect(400)
    await bad({ period: 'ano' })
    await bad({ period: 'custom', from: '2026-12-10' })
    await bad({ period: 'custom', from: '2026-12-10', to: '2026-12-01' })
    await bad({ period: 'custom', from: '2026-02-30', to: '2026-03-01' })
    const tooLong = await bad({ period: 'custom', from: '2025-01-01', to: '2026-12-31' })
    expect(tooLong.body.message).toMatch(/366 dias/)
  })
})

describe('pagamento de plano pelo Stripe (invoice.paid)', () => {
  async function stripeSubscriptionFor(ctx: Ctx, id: string) {
    const stripe = createStripeFake()
    setStripeApi(stripe.api)
    await prisma.subscription.update({ where: { id: ctx.subscriptionId }, data: { stripeSubscriptionId: id } })
    stripe.subscriptions.set(
      id,
      stripeSubscription({ id, start: new Date('2026-12-01T03:00:00Z'), end: new Date('2027-01-01T03:00:00Z') }),
    )
  }

  const invoicePaid = (subscription: string, invoiceId: string, amount: number) =>
    sendStripeEvent('invoice.paid', {
      id: invoiceId,
      amount_paid: amount,
      created: Math.floor(Date.parse('2026-12-10T12:00:00Z') / 1000),
      status_transitions: { paid_at: Math.floor(Date.parse('2026-12-10T12:05:00Z') / 1000) },
      parent: { subscription_details: { subscription } },
    }).expect(200)

  it('grava no estabelecimento dono da assinatura, e não em outro', async () => {
    const other = await setup() // outro estabelecimento, com assinatura própria
    const ctx = await setup()
    await stripeSubscriptionFor(ctx, 'sub_real_1')

    await invoicePaid('sub_real_1', 'in_1', 7990)

    const payments = await prisma.planPayment.findMany()
    expect(payments).toEqual([
      expect.objectContaining({
        establishmentId: ctx.establishmentId,
        subscriptionId: ctx.subscriptionId,
        stripeInvoiceId: 'in_1',
        amountCents: 7990,
        paidAt: new Date('2026-12-10T12:05:00Z'),
      }),
    ])
    expect((await report(ctx.biz, { period: 'month' })).totals.plansCents).toBe(7990)
    expect((await report(other.biz, { period: 'month' })).totals.plansCents).toBe(0)
  })

  it('o mesmo aviso duas vezes conta uma vez só; valor zero não grava', async () => {
    const ctx = await setup()
    await stripeSubscriptionFor(ctx, 'sub_real_2')

    await invoicePaid('sub_real_2', 'in_2', 7990)
    await invoicePaid('sub_real_2', 'in_2', 7990)
    await invoicePaid('sub_real_2', 'in_cupom', 0)

    expect(await prisma.planPayment.count()).toBe(1)
    expect((await report(ctx.biz, { period: 'month' })).totals.plansCents).toBe(7990)
  })
})
