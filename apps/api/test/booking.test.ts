import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isOverlapViolation, prisma } from '../src/lib/prisma.js'
import { api, bearer, createBusinessWithTeam, createClient, createOwner } from './helpers.js'

// "Agora" fixo: segunda-feira, 07/12/2026, 10:00 em São Paulo (13:00 UTC).
// Só o relógio é falso; o resto (banco, rede) funciona normal.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T13:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

const TODAY = '2026-12-07' // segunda
const TOMORROW = '2026-12-08' // terça
const SUNDAY = '2026-12-13' // fechado

const setupBusiness = () => createBusinessWithTeam()

async function freeTimes(slug: string, query: Record<string, string>) {
  const res = await api().get(`/public/establishments/${slug}/availability`).query(query).expect(200)
  return res.body.times as string[]
}

describe('página pública do estabelecimento', () => {
  it('mostra dados, horário da semana, serviços e profissionais', async () => {
    const { auth, slug } = await setupBusiness()
    // Serviço desativado e serviço sem profissional não aparecem
    const off = await api().post('/owner/services').set(auth).send({ name: 'Barba', priceCents: 3000, durationMinutes: 20 })
    await api().patch(`/owner/services/${off.body.service.id}`).set(auth).send({ active: false }).expect(200)
    await api().post('/owner/services').set(auth).send({ name: 'Sobrancelha', priceCents: 1500, durationMinutes: 15 })

    const res = await api().get(`/public/establishments/${slug}`).expect(200)

    expect(res.body.establishment).toMatchObject({ name: 'Barbearia do Zé', slug })
    expect(res.body.establishment.id).toBeUndefined()
    expect(res.body.businessHours).toHaveLength(7)
    expect(res.body.businessHours[0].open).toBe(false)
    expect(res.body.services.map((s: { name: string }) => s.name)).toEqual(['Corte'])
    expect(res.body.services[0].professionalIds).toHaveLength(2)
    expect(res.body.professionals.map((p: { name: string }) => p.name)).toEqual(['Ana', 'Zé'])
    expect(res.body.bookingWindow).toEqual({ firstDay: TODAY, lastDay: '2027-01-05' })
  })

  it('slug que não existe: 404', async () => {
    const res = await api().get('/public/establishments/nao-existe').expect(404)
    expect(res.body.message).toBe('Estabelecimento não encontrado')
  })
})

describe('horários livres pela API', () => {
  it('hoje começa depois de agora; amanhã começa na abertura; pula o almoço', async () => {
    const { slug, corte } = await setupBusiness()

    const today = await freeTimes(slug, { serviceId: corte, date: TODAY })
    expect(today[0]).toBe('10:15') // agora são 10:00
    expect(today).not.toContain('12:00')

    const tomorrow = await freeTimes(slug, { serviceId: corte, date: TOMORROW })
    expect(tomorrow[0]).toBe('09:00')
    expect(tomorrow).toContain('11:30')
    expect(tomorrow).not.toContain('11:45')
    expect(tomorrow.at(-1)).toBe('17:30')
  })

  it('domingo (fechado), ontem e depois de 30 dias: nenhum horário', async () => {
    const { slug, corte } = await setupBusiness()
    expect(await freeTimes(slug, { serviceId: corte, date: SUNDAY })).toEqual([])
    expect(await freeTimes(slug, { serviceId: corte, date: '2026-12-06' })).toEqual([])
    expect(await freeTimes(slug, { serviceId: corte, date: '2027-01-06' })).toEqual([])
  })

  it('valida o dia e o serviço', async () => {
    const { slug, corte } = await setupBusiness()
    await api().get(`/public/establishments/${slug}/availability`).query({ serviceId: corte, date: '2026-02-30' }).expect(400)
    await api().get(`/public/establishments/${slug}/availability`).query({ serviceId: 'x', date: TOMORROW }).expect(404)
  })
})

describe('agendar', () => {
  it('cliente agenda e o horário deixa de aparecer para aquele profissional', async () => {
    const { slug, corte, ze } = await setupBusiness()
    const client = await createClient()

    const res = await api()
      .post('/appointments')
      .set(bearer(client.token))
      .send({ serviceId: corte, professionalId: ze, date: TOMORROW, time: '09:00' })
      .expect(201)

    expect(res.body.appointment).toMatchObject({
      startsAt: '2026-12-08T12:00:00.000Z', // 09:00 em São Paulo
      endsAt: '2026-12-08T12:30:00.000Z',
      status: 'CONFIRMED',
      priceCents: 4500,
      payAtPlaceCents: 4500,
      services: [{ name: 'Corte', priceCents: 4500, planName: null }],
      professional: { name: 'Zé' },
    })

    const zeTimes = await freeTimes(slug, { serviceId: corte, professionalId: ze, date: TOMORROW })
    expect(zeTimes).not.toContain('09:00')
    expect(zeTimes).not.toContain('09:15')
    expect(zeTimes[0]).toBe('09:30')

    // "Qualquer um" ainda mostra 09:00, porque a Ana está livre
    expect(await freeTimes(slug, { serviceId: corte, date: TOMORROW })).toContain('09:00')
  })

  it('"qualquer um" fica com quem está livre', async () => {
    const { corte, ze } = await setupBusiness()
    const client = await createClient()
    const book = (professionalId: string | null) =>
      api()
        .post('/appointments')
        .set(bearer(client.token))
        .send({ serviceId: corte, professionalId, date: TOMORROW, time: '09:00' })

    await book(ze).expect(201)
    const res = await book(null).expect(201)
    expect(res.body.appointment.professional.name).toBe('Ana')

    // Os dois ocupados às 09:00
    await book(null).expect(409)
  })

  it('não marca duas vezes o mesmo horário do mesmo profissional', async () => {
    const { corte, ze } = await setupBusiness()
    const a = await createClient()
    const b = await createClient()
    const body = { serviceId: corte, professionalId: ze, date: TOMORROW, time: '10:00' }

    await api().post('/appointments').set(bearer(a.token)).send(body).expect(201)
    const res = await api().post('/appointments').set(bearer(b.token)).send({ ...body, time: '10:15' }).expect(409)
    expect(res.body.message).toMatch(/ocupado/)
  })

  it('recusa horário que já passou, fora do expediente e depois de 30 dias', async () => {
    const { corte, ze } = await setupBusiness()
    const client = await createClient()
    const book = (date: string, time: string) =>
      api().post('/appointments').set(bearer(client.token)).send({ serviceId: corte, professionalId: ze, date, time })

    expect((await book(TODAY, '09:30').expect(400)).body.message).toMatch(/já passou/)
    expect((await book(TODAY, '10:00').expect(400)).body.message).toMatch(/já passou/)
    await book(TODAY, '12:00').expect(409) // almoço
    await book(SUNDAY, '10:00').expect(409) // fechado
    await book(TOMORROW, '17:45').expect(409) // terminaria depois das 18:00
    expect((await book('2027-01-06', '10:00').expect(400)).body.message).toMatch(/30 dias/)
    await book(TODAY, '10:15').expect(201)
  })

  it('só cliente logado agenda', async () => {
    const { token, corte } = await setupBusiness()
    const body = { serviceId: corte, date: TOMORROW, time: '09:00' }

    await api().post('/appointments').send(body).expect(401)
    await api().post('/appointments').set(bearer(token)).send(body).expect(403)
  })

  it('o banco também barra sobreposição, e a API reconhece esse erro', async () => {
    const { corte, ze, token } = await setupBusiness()
    const client = await createClient()
    const establishmentId = (await api().get('/owner/establishment').set(bearer(token))).body.establishment.id
    const base = {
      establishmentId,
      clientId: client.user.id,
      professionalId: ze,
      services: { create: { serviceId: corte, position: 1, priceCents: 1 } },
    }

    await prisma.appointment.create({
      data: { ...base, startsAt: new Date('2026-12-08T12:00Z'), endsAt: new Date('2026-12-08T12:30Z') },
    })
    const error = await prisma.appointment
      .create({ data: { ...base, startsAt: new Date('2026-12-08T12:15Z'), endsAt: new Date('2026-12-08T12:45Z') } })
      .catch((e: unknown) => e)

    expect(isOverlapViolation(error)).toBe(true)
  })
})
