import { cpf } from 'cpf-cnpj-validator'
import { describe, expect, it } from 'vitest'
import { DEMO_CLIENT_EMAIL, DEMO_OWNER_EMAIL, DEMO_PASSWORD, DEMO_SLUG } from '../src/demo/demo-accounts.js'
import { seedDemo } from '../src/demo/seed-demo.js'
import { FICTIONAL_ESTABLISHMENTS } from '../src/demo/seed-fictional.js'
import { prisma } from '../src/lib/prisma.js'
import { addDays, nowInZone, weekdayOf } from '../src/lib/timezone.js'
import { api, bearer, book, createBusinessWithTeam, createClient, newCpf } from './helpers.js'

const login = async (email: string) =>
  (await api().post('/auth/login').send({ email, password: DEMO_PASSWORD }).expect(200)).body.token as string

describe('dados de demonstração', { timeout: 60_000 }, () => {
  it('cria a barbearia completa, com as contas demo funcionando', async () => {
    const result = await seedDemo(prisma)

    const page = await api().get(`/public/establishments/${DEMO_SLUG}`).expect(200)
    expect(page.body.establishment).toMatchObject({
      name: 'Barbearia Demonstrativa',
      slug: 'barbearia-demo',
      demo: true,
      street: 'Rua da Demonstração',
      number: '100',
      neighborhood: 'Centro',
      city: 'Curitiba',
      state: 'PR',
      logoUrl: '/demo/logo.png',
      coverUrl: '/demo/capa.png',
    })
    expect(page.body.establishment.zipCode).toMatch(/^\d{8}$/)
    expect(page.body.establishment.contacts).toEqual([
      { phone: '4130000000', type: 'LANDLINE', whatsapp: false },
      { phone: '41900000000', type: 'MOBILE', whatsapp: true },
    ])
    expect(page.body.establishment).toMatchObject({
      instagram: 'barbeariademonstrativa.demo',
      facebook: 'barbeariademonstrativa.demo',
      tiktok: 'barbeariademonstrativa.demo',
      website: 'https://www.example.com',
    })
    expect(page.body.services).toHaveLength(5)
    expect(page.body.professionals).toHaveLength(3)
    expect(page.body.businessHours.filter((d: { open: boolean }) => d.open)).toHaveLength(6) // domingo fechado

    const ownerToken = await login(DEMO_OWNER_EMAIL)
    const today = await api().get('/owner/appointments').set(bearer(ownerToken)).expect(200)
    expect(today.body.date).toBe(nowInZone(new Date(), 'America/Sao_Paulo').date)

    const clientToken = await login(DEMO_CLIENT_EMAIL)
    // CPF válido (gerado pelo pacote): o cliente demo não cai no bloqueio de agendamento
    const demoClient = await prisma.user.findUniqueOrThrow({ where: { email: DEMO_CLIENT_EMAIL } })
    expect(demoClient.name).toBe('Cliente Demonstrativo')
    expect(demoClient.cpf && cpf.isValid(demoClient.cpf)).toBe(true)
    const mine = await api().get('/appointments').set(bearer(clientToken)).expect(200)
    expect(mine.body.upcoming).toHaveLength(2)
    expect(mine.body.past).toHaveLength(3)
    expect(mine.body.past.map((a: { status: string }) => a.status)).toContain('CANCELLED')
    // Vários serviços: o cliente demo tem pelo menos um próximo e um no histórico com dois serviços
    const several = (list: { services: unknown[] }[]) => list.filter((a) => a.services.length > 1).length
    expect(several(mine.body.upcoming)).toBeGreaterThanOrEqual(1)
    expect(several(mine.body.past)).toBeGreaterThanOrEqual(1)
    expect(result.multiService).toBeGreaterThan(20)
    expect(page.body.services.find((s: { name: string }) => s.name === 'Corte masculino').cleanupMinutes).toBe(5)

    // Avaliações variadas, algumas respondidas; uma é do cliente demo, e o
    // atendimento concluído mais recente dele ainda espera avaliação
    expect(page.body.rating.count).toBe(result.reviews)
    expect(result.reviews).toBeGreaterThan(20)
    const all = await prisma.review.findMany({ select: { rating: true, reply: true } })
    expect(new Set(all.map((r) => r.rating)).size).toBeGreaterThanOrEqual(3)
    expect(all.some((r) => r.reply)).toBe(true)
    expect(all.some((r) => !r.reply)).toBe(true)
    const reviewed = mine.body.past.filter((a: { review: unknown }) => a.review)
    expect(reviewed).toHaveLength(1)
    const pending = await api().get('/reviews/pending').set(bearer(clientToken)).expect(200)
    expect(pending.body.appointment).not.toBeNull()

    // Planos: 2 na página; o cliente demo assina o "Plano Corte e Barba", com agendamentos cobertos
    expect(page.body.plans).toHaveLength(2)
    const plans = await api().get('/subscriptions').set(bearer(clientToken)).expect(200)
    expect(plans.body.subscriptions).toHaveLength(1)
    expect(plans.body.subscriptions[0]).toMatchObject({ status: 'ACTIVE', plan: { name: 'Plano Corte e Barba' } })
    const covered = [...mine.body.upcoming, ...mine.body.past].filter((a: { services: { planName: string | null }[] }) =>
      a.services.some((s) => s.planName),
    )
    expect(covered.length).toBeGreaterThan(0)
    expect(result.covered).toBeGreaterThan(5)
    const owner = await api().get('/owner/plans').set(bearer(ownerToken)).expect(200)
    const statuses = await prisma.subscription.findMany({ select: { status: true } })
    expect(new Set(statuses.map((s) => s.status))).toEqual(new Set(['ACTIVE', 'PAST_DUE', 'CANCELED']))
    expect(owner.body.plans.every((p: { locked: boolean }) => p.locked)).toBe(true)

    // Resumo do dono: uns 3 meses de histórico e pagamentos de plano
    expect(result.planPayments).toBeGreaterThan(15)
    const summary = await api().get('/owner/reports').query({ period: 'last-month' }).set(bearer(ownerToken)).expect(200)
    expect(summary.body.totals.attended).toBeGreaterThan(200)
    expect(summary.body.totals.plansCents).toBeGreaterThan(0)
    expect(summary.body.totals.noShows).toBeGreaterThan(0)
    expect(summary.body.totals.cancelled).toBeGreaterThan(0)
    const quarter = await prisma.planPayment.findMany({ select: { paidAt: true } })
    const months = new Set(quarter.map((p) => p.paidAt.toISOString().slice(0, 7)))
    expect(months.size).toBeGreaterThanOrEqual(3)

    // Alguns agendamentos feitos pelo dono, para clientes sem login (que não avaliam)
    expect(result.ownerBooked).toBeGreaterThan(50)
    const noLogin = await prisma.user.findMany({ where: { createdByEstablishmentId: { not: null } } })
    expect(noLogin.length).toBeGreaterThan(0)
    expect(noLogin.every((u) => u.email === null && u.passwordHash === null)).toBe(true)
    expect(await prisma.review.count({ where: { clientId: { in: noLogin.map((u) => u.id) } } })).toBe(0)

    expect(result.appointments).toBeGreaterThan(200)
    expect(result.upcoming).toBeGreaterThan(30)
  })

  it('os agendamentos ficam em volta de hoje (uns 3 meses para trás, 2 semanas para frente)', async () => {
    const now = new Date()
    await seedDemo(prisma, now)

    const all = await prisma.appointment.findMany({ select: { startsAt: true, endsAt: true, status: true } })
    const today = nowInZone(now, 'America/Sao_Paulo').date
    const first = all.reduce((min, a) => (a.startsAt < min ? a.startsAt : min), all[0].startsAt)
    const last = all.reduce((max, a) => (a.startsAt > max ? a.startsAt : max), all[0].startsAt)

    expect(first.toISOString().slice(0, 10) >= addDays(today, -92)).toBe(true)
    expect(first.toISOString().slice(0, 10) <= addDays(today, -85)).toBe(true)
    expect(last.toISOString().slice(0, 10) <= addDays(today, 14)).toBe(true)
    // Nada no futuro já "concluído" ou "faltou"
    const futureDone = all.filter((a) => a.startsAt > now && (a.status === 'COMPLETED' || a.status === 'NO_SHOW'))
    expect(futureDone).toHaveLength(0)
  })

  it('com outra data de "hoje", os agendamentos andam junto', async () => {
    await seedDemo(prisma, new Date('2030-03-12T15:00:00Z'))
    const upcoming = await prisma.appointment.count({ where: { startsAt: { gt: new Date('2030-03-12T15:00:00Z') } } })
    // Uns 3 meses antes de 12/03/2030: nada antes de dezembro de 2029
    const before2030 = await prisma.appointment.count({ where: { startsAt: { lt: new Date('2029-12-01T00:00:00Z') } } })
    expect(upcoming).toBeGreaterThan(30)
    expect(before2030).toBe(0)
  })

  it('rodar de novo recria do zero e não mexe nas outras contas', async () => {
    // Uma barbearia de verdade, com um cliente de verdade que também agendou na demo
    const real = await createBusinessWithTeam('Barbearia de Verdade')
    const realClient = await createClient()
    // Next open day (the test business is closed on Sundays)
    let day = addDays(nowInZone(new Date(), 'America/Sao_Paulo').date, 1)
    if (weekdayOf(day) === 0) day = addDays(day, 1)
    await book(realClient.token, { serviceId: real.corte, professionalId: null, date: day, time: '10:00' }).expect(201)

    const first = await seedDemo(prisma)
    const demoService = (await api().get(`/public/establishments/${DEMO_SLUG}`)).body.services[0].id as string
    // First free time at the demo barbershop in the next days (Sunday is closed)
    let booked = false
    for (let i = 1; i <= 3 && !booked; i++) {
      const date = addDays(nowInZone(new Date(), 'America/Sao_Paulo').date, i)
      const { times } = (
        await api().get(`/public/establishments/${DEMO_SLUG}/availability`).query({ serviceId: demoService, date })
      ).body
      if (times.length) {
        await book(realClient.token, { serviceId: demoService, professionalId: null, date, time: times[0] }).expect(201)
        booked = true
      }
    }
    expect(booked).toBe(true)
    expect((await api().get('/appointments').set(bearer(realClient.token))).body.upcoming).toHaveLength(2)

    const second = await seedDemo(prisma)

    expect(second.appointments).toBe(first.appointments)
    expect(await prisma.establishment.count({ where: { slug: DEMO_SLUG } })).toBe(1)
    // Clientes + dono da demo + um dono para cada fictício
    expect(await prisma.user.count({ where: { email: { endsWith: '@kortaki.demo' } } })).toBe(
      first.clients + 1 + first.fictional.created,
    )
    expect(second.fictional).toEqual(first.fictional)

    // A conta e o agendamento de verdade continuam lá
    const mine = await api().get('/appointments').set(bearer(realClient.token)).expect(200)
    expect(mine.body.upcoming.map((a: { establishment: { name: string } }) => a.establishment.name)).toEqual([
      'Barbearia de Verdade',
    ])
    await api().get(`/public/establishments/${real.slug}`).expect(200)
  })

  it('não toma o link de um estabelecimento de verdade', async () => {
    const real = await createBusinessWithTeam('Barbearia Demo') // ganha o link "barbearia-demo"
    expect(real.slug).toBe(DEMO_SLUG)
    await expect(seedDemo(prisma)).rejects.toThrow(/já é de um estabelecimento de verdade/)
    await api().get(`/public/establishments/${DEMO_SLUG}`).expect(200)
  })

  it('ninguém consegue criar conta com email @kortaki.demo', async () => {
    const res = await api()
      .post('/auth/register/client')
      .send({ name: 'Fulano', email: 'fulano@kortaki.demo', phone: '41999990000', cpf: newCpf(), password: 'senha12345' })
      .expect(400)
    expect(res.body.fieldErrors.email).toMatch(/reservado/)
  })

  describe('estabelecimentos fictícios da busca', () => {
    const tomorrow = () => addDays(nowInZone(new Date(), 'America/Sao_Paulo').date, 1)

    it('cria uns 10 em bairros de Curitiba, com tipo, posição e avaliações, marcados como demonstração', async () => {
      const result = await seedDemo(prisma)
      expect(result.fictional.created).toBe(FICTIONAL_ESTABLISHMENTS.length)
      expect(FICTIONAL_ESTABLISHMENTS.length).toBeGreaterThanOrEqual(10)

      const fictional = await prisma.establishment.findMany({
        where: { slug: { in: FICTIONAL_ESTABLISHMENTS.map((f) => f.slug) } },
        include: { services: true, professionals: true, businessHours: true },
      })
      expect(fictional).toHaveLength(FICTIONAL_ESTABLISHMENTS.length)
      for (const e of fictional) {
        expect(e).toMatchObject({ isDemo: true, city: 'Curitiba', state: 'PR' })
        expect(e.latitude).toBeCloseTo(-25.4, 0)
        expect(e.longitude).toBeCloseTo(-49.3, 0)
        expect(e.services.length).toBeGreaterThan(0)
        expect(e.professionals.length).toBeGreaterThan(0)
        expect(e.businessHours.length).toBe(6)
      }
      expect(new Set(fictional.map((e) => e.type))).toEqual(new Set(['BARBERSHOP', 'HAIRDRESSER', 'BEAUTY_SALON', 'NAIL_SALON']))
      expect(new Set(fictional.map((e) => e.neighborhood)).size).toBe(fictional.length)

      // Na busca: todos (e a demo), com "Demonstração"
      const res = await api().post('/public/search').send({ position: { latitude: -25.4284, longitude: -49.2733 } }).expect(200)
      expect(res.body.total).toBe(FICTIONAL_ESTABLISHMENTS.length + 1)
      expect(res.body.results.every((r: { isDemo: boolean }) => r.isDemo)).toBe(true)
      const pins = await api().post('/public/search/pins').send({}).expect(200)
      expect(pins.body.pins).toHaveLength(FICTIONAL_ESTABLISHMENTS.length + 1)
    })

    it('"Melhor avaliação": da maior nota para a menor, 5,0 com 2 avaliações cai algumas posições', async () => {
      await seedDemo(prisma)
      const res = await api().post('/public/search').send({ sort: 'rating' }).expect(200)
      const slugs = res.body.results.map((r: { slug: string }) => r.slug)
      expect(slugs.slice(0, 3)).toEqual(['unhas-bigorrilho', 'barbearia-batel-classica', 'esmalteria-juveve'])
      // 5,0 com 2 conta como 4,5: atrás dos 4,5 com mais avaliações, na frente dos 4,4
      expect(slugs.indexOf('esmalteria-alto-da-xv')).toBe(5)
      // Nota mostrada nunca sobe ao descer a lista (fora o 5,0 com poucas avaliações)
      const averages = res.body.results
        .filter((r: { rating: { count: number } }) => r.rating.count > 3)
        .map((r: { rating: { average: number } }) => r.rating.average)
      expect(averages).toEqual([...averages].sort((x, y) => y - x))
      // Sem avaliações: no fim
      expect(slugs.at(-1)).toBe('espaco-beleza-boqueirao')
    })

    it('a página avisa que é fictício; ninguém agenda nem assina lá', async () => {
      await seedDemo(prisma)
      const page = await api().get('/public/establishments/barbearia-batel-classica').expect(200)
      expect(page.body.establishment).toMatchObject({ fictional: true, demo: true })
      expect((await api().get(`/public/establishments/${DEMO_SLUG}`)).body.establishment.fictional).toBe(false)

      const serviceId = page.body.services[0].id as string
      const message = 'Estabelecimento de demonstração: agende na Barbearia Demonstrativa'
      // Conta de verdade
      const real = await createClient()
      const blocked = await book(real.token, { serviceId, professionalId: null, date: tomorrow(), time: '10:00' }).expect(403)
      expect(blocked.body.message).toBe(message)
      // Conta demo: a mesma mensagem (não a de "conta de demonstração")
      const demo = await login(DEMO_CLIENT_EMAIL)
      const demoBlocked = await book(demo, { serviceId, professionalId: null, date: tomorrow(), time: '10:00' }).expect(403)
      expect(demoBlocked.body.message).toBe(message)
    })

    it('ninguém entra como dono de um fictício', async () => {
      await seedDemo(prisma)
      await api()
        .post('/auth/login')
        .send({ email: 'ficticio-barbearia-batel-classica@kortaki.demo', password: DEMO_PASSWORD })
        .expect(401)
    })

    it('um link de fictício que já é de um estabelecimento de verdade fica com o de verdade', async () => {
      const real = await createBusinessWithTeam('Barbearia Portão') // ganha o link "barbearia-portao"
      expect(real.slug).toBe('barbearia-portao')

      const result = await seedDemo(prisma)
      expect(result.fictional).toMatchObject({ created: FICTIONAL_ESTABLISHMENTS.length - 1, skipped: 1 })
      const page = await api().get('/public/establishments/barbearia-portao').expect(200)
      expect(page.body.establishment.fictional).toBe(false)
      // E continua lá depois de recriar de novo
      await seedDemo(prisma)
      await api().get('/public/establishments/barbearia-portao').expect(200)
    })
  })
})
