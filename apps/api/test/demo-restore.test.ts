import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEMO_CLIENT_EMAIL, DEMO_OWNER_EMAIL, DEMO_PASSWORD, DEMO_SLUG } from '../src/demo/demo-accounts.js'
import { DEMO_ONLY_MESSAGE } from '../src/demo/demo-scope.js'
import { seedDemo } from '../src/demo/seed-demo.js'
import { prisma } from '../src/lib/prisma.js'
import { setStripeApi } from '../src/lib/stripe.js'
import { resetDemoRestoreLimit } from '../src/routes/demo.js'
import { addDays, nowInZone, weekdayOf } from '../src/lib/timezone.js'
import { api, bearer, book, createBusinessWithTeam, createClient } from './helpers.js'
import { createStripeFake } from './stripe-fake.js'

const login = async (email: string) =>
  (await api().post('/auth/login').send({ email, password: DEMO_PASSWORD }).expect(200)).body.token as string

/** Next day the test business is open (closed on Sundays). */
function nextOpenDay() {
  let day = addDays(nowInZone(new Date(), 'America/Sao_Paulo').date, 1)
  if (weekdayOf(day) === 0) day = addDays(day, 1)
  return day
}

beforeEach(() => resetDemoRestoreLimit())

describe('seed da demo', { timeout: 60_000 }, () => {
  it('cria os 5 serviços (todos feitos por todos) e os 2 planos', async () => {
    await seedDemo(prisma)
    const page = (await api().get(`/public/establishments/${DEMO_SLUG}`).expect(200)).body

    const services = page.services.map((s: Record<string, unknown>) => ({
      name: s.name,
      priceCents: s.priceCents,
      durationMinutes: s.durationMinutes,
    }))
    expect(services).toEqual(
      expect.arrayContaining([
        { name: 'Corte masculino', priceCents: 4000, durationMinutes: 30 },
        { name: 'Barba', priceCents: 3000, durationMinutes: 20 },
        { name: 'Sobrancelha', priceCents: 1500, durationMinutes: 10 },
        { name: 'Corte infantil', priceCents: 3500, durationMinutes: 30 },
        { name: 'Pigmentação de barba', priceCents: 3500, durationMinutes: 30 },
      ]),
    )
    expect(services).toHaveLength(5)
    // Tempo de limpeza em todos (a regra de vários serviços aparece na demo)
    for (const s of page.services) expect(s.cleanupMinutes).toBeGreaterThan(0)

    const professionals = await prisma.professional.findMany({
      where: { establishment: { slug: DEMO_SLUG } },
      select: { services: { select: { id: true } } },
    })
    expect(professionals).toHaveLength(3)
    for (const p of professionals) expect(p.services).toHaveLength(5)

    const plans = page.plans.map((p: { name: string; priceCents: number; items: { quantityPerMonth: number }[] }) => ({
      name: p.name,
      priceCents: p.priceCents,
      items: p.items.length,
    }))
    expect(plans).toEqual(
      expect.arrayContaining([
        { name: 'Plano Corte', priceCents: 7990, items: 1 },
        { name: 'Plano Corte e Barba', priceCents: 12990, items: 2 },
      ]),
    )
    expect(plans).toHaveLength(2)

    // Os agendamentos da barbearia usam só os serviços novos (os fictícios da busca têm os seus)
    const names = await prisma.appointmentService.findMany({
      where: { appointment: { establishment: { slug: DEMO_SLUG } } },
      select: { service: { select: { name: true } } },
    })
    const allowed = new Set(services.map((s: { name: string }) => s.name))
    expect(names.every((n) => allowed.has(n.service.name))).toBe(true)

    // O app instalado da demo usa o logo dela
    const manifest = JSON.parse((await api().get(`/public/establishments/${DEMO_SLUG}/manifest`)).text)
    expect(manifest.icons.map((i: { src: string }) => i.src)).toEqual(['/demo/logo-192.png', '/demo/logo.png'])
  })

  it('não cria nada no Stripe (rodar de hora em hora não acumula produtos)', async () => {
    const stripe = createStripeFake()
    let calls = 0
    setStripeApi({
      createCustomer: (...args) => (calls++, stripe.api.createCustomer(...args)),
      createCheckout: (...args) => (calls++, stripe.api.createCheckout(...args)),
      getSubscription: (...args) => (calls++, stripe.api.getSubscription(...args)),
      setCancelAtPeriodEnd: (...args) => (calls++, stripe.api.setCancelAtPeriodEnd(...args)),
    })
    try {
      await seedDemo(prisma)
      await seedDemo(prisma)
      expect(calls).toBe(0)
      const subs = await prisma.subscription.findMany({ select: { stripeSubscriptionId: true } })
      expect(subs.every((s) => s.stripeSubscriptionId.startsWith('demo_'))).toBe(true)
    } finally {
      setStripeApi()
    }
  })

  it('não mexe em dados de fora da demo', async () => {
    const real = await createBusinessWithTeam('Barbearia de Verdade')
    const realClient = await createClient()
    await book(realClient.token, { serviceId: real.corte, professionalId: null, date: nextOpenDay(), time: '10:00' })
      .expect(201)
    await api().put(`/favorites/${real.slug}`).set(bearer(realClient.token)).expect(204)
    const realId = (await prisma.establishment.findUniqueOrThrow({ where: { slug: real.slug } })).id
    await prisma.plan.create({ data: { establishmentId: realId, name: 'Plano de Verdade', priceCents: 5000 } })

    const snapshot = async () => ({
      users: await prisma.user.findMany({
        where: { email: { not: { endsWith: '@kortaki.demo' } } },
        select: { id: true, name: true, email: true },
        orderBy: { id: 'asc' },
      }),
      establishment: await prisma.establishment.findUniqueOrThrow({ where: { id: realId } }),
      services: await prisma.service.count({ where: { establishmentId: realId } }),
      professionals: await prisma.professional.count({ where: { establishmentId: realId } }),
      appointments: await prisma.appointment.count({ where: { establishmentId: realId } }),
      plans: await prisma.plan.count({ where: { establishmentId: realId } }),
      favorites: await prisma.favorite.count({ where: { establishmentId: realId } }),
      hours: await prisma.businessHour.count({ where: { establishmentId: realId } }),
    })

    const before = await snapshot()
    await seedDemo(prisma)
    await seedDemo(prisma)
    expect(await snapshot()).toEqual(before)
  })
})

describe('Restaurar demonstração', { timeout: 60_000 }, () => {
  it('conta demo restaura tudo e continua logada', async () => {
    await seedDemo(prisma)
    const ownerToken = await login(DEMO_OWNER_EMAIL)
    // O visitante mexeu: criou um serviço e mudou o nome
    await api()
      .post('/owner/services')
      .set(bearer(ownerToken))
      .send({ name: 'Serviço do visitante', priceCents: 1000, durationMinutes: 10 })
      .expect(201)
    await api().patch('/owner/establishment').set(bearer(ownerToken)).send({ name: 'Nome trocado' }).expect(200)

    const res = await api().post('/demo/restore').set(bearer(ownerToken)).expect(200)
    expect(res.body.user).toMatchObject({ email: DEMO_OWNER_EMAIL, role: 'OWNER' })

    const page = (await api().get(`/public/establishments/${DEMO_SLUG}`).expect(200)).body
    expect(page.establishment.name).toBe('Barbearia Demonstrativa')
    expect(page.services).toHaveLength(5)
    // O login novo funciona (as contas foram recriadas)
    await api().get('/auth/me').set(bearer(res.body.token)).expect(200)
  })

  it('cliente demo também restaura', async () => {
    await seedDemo(prisma)
    const res = await api().post('/demo/restore').set(bearer(await login(DEMO_CLIENT_EMAIL))).expect(200)
    expect(res.body.user.email).toBe(DEMO_CLIENT_EMAIL)
  })

  it('conta normal é recusada e nada muda', async () => {
    await seedDemo(prisma)
    const client = await createClient()
    const before = await prisma.appointment.findMany({ select: { id: true }, orderBy: { id: 'asc' } })

    const res = await api().post('/demo/restore').set(bearer(client.token)).expect(403)
    expect(res.body.message).toMatch(/Só as contas de demonstração/)
    expect(await prisma.appointment.findMany({ select: { id: true }, orderBy: { id: 'asc' } })).toEqual(before)

    await api().post('/demo/restore').expect(401) // sem login
  })

  it('no máximo uma vez por minuto', async () => {
    await seedDemo(prisma)
    const first = await api().post('/demo/restore').set(bearer(await login(DEMO_CLIENT_EMAIL))).expect(200)
    const again = await api().post('/demo/restore').set(bearer(first.body.token)).expect(429)
    expect(again.body.message).toMatch(/1 minuto/)
  })
})

describe('contas demo só usam a Barbearia Demonstrativa', { timeout: 60_000 }, () => {
  afterEach(() => setStripeApi())

  it('recusa agendar, favoritar, avaliar e assinar em outro estabelecimento', async () => {
    await seedDemo(prisma)
    const real = await createBusinessWithTeam('Barbearia de Verdade')
    const realId = (await prisma.establishment.findUniqueOrThrow({ where: { slug: real.slug } })).id
    const token = await login(DEMO_CLIENT_EMAIL)
    const demoClient = await prisma.user.findUniqueOrThrow({ where: { email: DEMO_CLIENT_EMAIL } })

    const booking = await book(token, { serviceId: real.corte, professionalId: null, date: nextOpenDay(), time: '10:00' })
      .expect(403)
    expect(booking.body.message).toBe(DEMO_ONLY_MESSAGE)
    expect(await prisma.appointment.count({ where: { establishmentId: realId } })).toBe(0)

    const favorite = await api().put(`/favorites/${real.slug}`).set(bearer(token)).expect(403)
    expect(favorite.body.message).toBe(DEMO_ONLY_MESSAGE)

    // Um atendimento concluído lá (criado direto no banco) não pode ser avaliado
    const past = new Date(Date.now() - 2 * 86_400_000)
    const appointment = await prisma.appointment.create({
      data: {
        establishmentId: realId,
        clientId: demoClient.id,
        professionalId: real.ze,
        startsAt: past,
        endsAt: new Date(past.getTime() + 30 * 60_000),
        status: 'COMPLETED',
      },
    })
    const review = await api().post('/reviews').set(bearer(token)).send({ appointmentId: appointment.id, rating: 5 })
    expect(review.status).toBe(403)
    expect(review.body.message).toBe(DEMO_ONLY_MESSAGE)

    setStripeApi(createStripeFake().api)
    const plan = await prisma.plan.create({ data: { establishmentId: realId, name: 'Plano', priceCents: 5000 } })
    const checkout = await api().post('/subscriptions/checkout').set(bearer(token)).send({ planId: plan.id })
    expect(checkout.status).toBe(403)
    expect(checkout.body.message).toBe(DEMO_ONLY_MESSAGE)
  })

  it('na própria demo, a conta demo agenda e favorita normalmente', async () => {
    await seedDemo(prisma)
    const token = await login(DEMO_CLIENT_EMAIL)
    await api().put(`/favorites/${DEMO_SLUG}`).set(bearer(token)).expect(204)

    const serviceId = (await api().get(`/public/establishments/${DEMO_SLUG}`)).body.services[0].id as string
    let booked = false
    for (let i = 1; i <= 4 && !booked; i++) {
      const date = addDays(nowInZone(new Date(), 'America/Sao_Paulo').date, i)
      const { times } = (await api().get(`/public/establishments/${DEMO_SLUG}/availability`).query({ serviceId, date }))
        .body
      if (times.length) {
        await book(token, { serviceId, professionalId: null, date, time: times[0] }).expect(201)
        booked = true
      }
    }
    expect(booked).toBe(true)
  })

  it('conta normal continua agendando em qualquer estabelecimento', async () => {
    const real = await createBusinessWithTeam('Barbearia de Verdade')
    const client = await createClient()
    await book(client.token, { serviceId: real.corte, professionalId: null, date: nextOpenDay(), time: '10:00' })
      .expect(201)
  })
})
