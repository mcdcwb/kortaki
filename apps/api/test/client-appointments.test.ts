import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, bearer, book, createBusinessWithTeam, createClient } from './helpers.js'

// "Agora" começa em segunda-feira, 07/12/2026, 10:00 em São Paulo (13:00 UTC).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T13:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

const TODAY = '2026-12-07'
const TOMORROW = '2026-12-08'

/** Moves the clock to a time in São Paulo, e.g. at('2026-12-08', '09:45'). */
const at = (date: string, time: string) => vi.setSystemTime(new Date(`${date}T${time}:00-03:00`))

const myAppointments = async (token: string) => (await api().get('/appointments').set(bearer(token)).expect(200)).body

describe('agendamentos do cliente', () => {
  it('separa próximos e histórico', async () => {
    const { corte, ze } = await createBusinessWithTeam()
    const client = await createClient()
    await book(client.token, { serviceId: corte, professionalId: ze, date: TOMORROW, time: '09:00' }).expect(201)
    await book(client.token, { serviceId: corte, professionalId: ze, date: TOMORROW, time: '10:00' }).expect(201)

    at(TOMORROW, '09:45') // o das 09:00 já terminou

    const { upcoming, past } = await myAppointments(client.token)
    expect(upcoming).toHaveLength(1)
    expect(upcoming[0]).toMatchObject({
      startsAt: '2026-12-08T13:00:00.000Z',
      status: 'CONFIRMED',
      services: [{ name: 'Corte' }],
      professional: { name: 'Zé' },
      establishment: { name: 'Barbearia do Zé', timezone: 'America/Sao_Paulo' },
    })
    expect(past).toHaveLength(1)
    expect(past[0].startsAt).toBe('2026-12-08T12:00:00.000Z')
  })

  it('cancela o próprio agendamento e o horário volta a ficar livre', async () => {
    const { slug, corte, ze } = await createBusinessWithTeam()
    const client = await createClient()
    const { body } = await book(client.token, { serviceId: corte, professionalId: ze, date: TOMORROW, time: '09:00' })

    const res = await api().post(`/appointments/${body.appointment.id}/cancel`).set(bearer(client.token)).expect(200)
    expect(res.body.appointment.status).toBe('CANCELLED')

    const free = await api()
      .get(`/public/establishments/${slug}/availability`)
      .query({ serviceId: corte, professionalId: ze, date: TOMORROW })
    expect(free.body.times).toContain('09:00')

    // Vai para o histórico, e não dá para cancelar de novo
    const { upcoming, past } = await myAppointments(client.token)
    expect(upcoming).toHaveLength(0)
    expect(past[0].status).toBe('CANCELLED')
    await api().post(`/appointments/${body.appointment.id}/cancel`).set(bearer(client.token)).expect(400)
  })

  it('não cancela depois que o horário começou', async () => {
    const { corte, ze } = await createBusinessWithTeam()
    const client = await createClient()
    const { body } = await book(client.token, { serviceId: corte, professionalId: ze, date: TODAY, time: '10:15' })

    at(TODAY, '10:20')

    const res = await api().post(`/appointments/${body.appointment.id}/cancel`).set(bearer(client.token)).expect(400)
    expect(res.body.message).toMatch(/já começou/)
    // Ainda está acontecendo: continua em "próximos"
    expect((await myAppointments(client.token)).upcoming).toHaveLength(1)
  })

  it('não vê nem cancela agendamento de outro cliente', async () => {
    const { token: ownerToken, corte, ze } = await createBusinessWithTeam()
    const a = await createClient()
    const b = await createClient()
    const { body } = await book(a.token, { serviceId: corte, professionalId: ze, date: TOMORROW, time: '09:00' })

    expect((await myAppointments(b.token)).upcoming).toHaveLength(0)
    await api().post(`/appointments/${body.appointment.id}/cancel`).set(bearer(b.token)).expect(404)
    await api().post(`/appointments/${body.appointment.id}/cancel`).set(bearer(ownerToken)).expect(403)
    await api().get('/appointments').expect(401)
  })

})

describe('agendar novamente (Início)', () => {
  const last = async (token: string) =>
    (await api().get('/appointments/last').set(bearer(token)).expect(200)).body.appointment

  it('sem nenhum agendamento: nada', async () => {
    const client = await createClient()
    expect(await last(client.token)).toBeNull()
  })

  it('o último que não foi cancelado, de preferência um concluído', async () => {
    const a = await createBusinessWithTeam('Barbearia A')
    const b = await createBusinessWithTeam('Salão B')
    const barba = (
      await api()
        .post('/owner/services')
        .set(a.auth)
        .send({ name: 'Barba', priceCents: 3000, durationMinutes: 30, professionalIds: [a.ze] })
        .expect(201)
    ).body.service.id as string
    const client = await createClient()

    const inA = await api()
      .post('/appointments')
      .set(bearer(client.token))
      .send({ serviceIds: [a.corte, barba], professionalId: a.ze, date: TOMORROW, time: '09:00' })
      .expect(201)
    const inB = await book(client.token, { serviceId: b.corte, professionalId: b.ana, date: TOMORROW, time: '11:00' }).expect(201)
    expect((await last(client.token)).establishment.name).toBe('Salão B') // o mais recente

    // Cancelado não conta
    await api().post(`/appointments/${inB.body.appointment.id}/cancel`).set(bearer(client.token)).expect(200)
    expect((await last(client.token)).establishment.name).toBe('Barbearia A')

    // Um concluído ganha de um mais recente que ainda não aconteceu
    await book(client.token, { serviceId: b.corte, professionalId: b.ana, date: TOMORROW, time: '15:00' }).expect(201)
    expect((await last(client.token)).establishment.name).toBe('Salão B')
    at(TOMORROW, '10:00')
    await api().patch(`/owner/appointments/${inA.body.appointment.id}`).set(a.auth).send({ status: 'COMPLETED' }).expect(200)

    expect(await last(client.token)).toMatchObject({
      id: inA.body.appointment.id,
      status: 'COMPLETED',
      services: [{ name: 'Barba' }, { name: 'Corte' }],
      professional: { name: 'Zé' },
      establishment: { name: 'Barbearia A', slug: a.slug },
      rebook: { serviceIds: [barba, a.corte], professionalId: a.ze },
    })
  })

  it('o que não existe mais fica de fora', async () => {
    const biz = await createBusinessWithTeam()
    const barba = (
      await api()
        .post('/owner/services')
        .set(biz.auth)
        .send({ name: 'Barba', priceCents: 3000, durationMinutes: 30, professionalIds: [biz.ze] })
        .expect(201)
    ).body.service.id as string
    const client = await createClient()
    await api()
      .post('/appointments')
      .set(bearer(client.token))
      .send({ serviceIds: [biz.corte, barba], professionalId: biz.ze, date: TOMORROW, time: '09:00' })
      .expect(201)

    // Barba desativada: abre só com o corte, ainda com o Zé
    await api().patch(`/owner/services/${barba}`).set(biz.auth).send({ active: false }).expect(200)
    expect((await last(client.token)).rebook).toEqual({ serviceIds: [biz.corte], professionalId: biz.ze })
    // A lista do card continua mostrando o que foi feito
    expect((await last(client.token)).services.map((s: { name: string }) => s.name)).toEqual(['Barba', 'Corte'])

    // Zé desativado: abre com o corte, sem profissional escolhido
    await api().patch(`/owner/professionals/${biz.ze}`).set(biz.auth).send({ active: false }).expect(200)
    expect((await last(client.token)).rebook).toEqual({ serviceIds: [biz.corte], professionalId: null })

    // Nenhum serviço vale mais: abre do começo
    await api().patch(`/owner/services/${biz.corte}`).set(biz.auth).send({ active: false }).expect(200)
    expect((await last(client.token)).rebook).toEqual({ serviceIds: [], professionalId: null })
  })
})

describe('perfil', () => {
  it('edita o celular; nome e CPF só com o suporte; email e senha têm rota própria', async () => {
    const client = await createClient()

    const res = await api().patch('/auth/me').set(bearer(client.token)).send({ phone: '(41) 98888-1111' }).expect(200)
    expect(res.body.user).toMatchObject({ name: 'Cliente Teste', phone: '41988881111', email: client.user.email })

    await api().patch('/auth/me').set(bearer(client.token)).send({ name: 'Maria Souza' }).expect(403)
    await api().patch('/auth/me').set(bearer(client.token)).send({ email: 'outro@teste.com' }).expect(400)

    const me = await api().get('/auth/me').set(bearer(client.token)).expect(200)
    expect(me.body.user).toMatchObject({ name: 'Cliente Teste', email: client.user.email })
  })

  it('valida o celular', async () => {
    const client = await createClient()
    const res = await api().patch('/auth/me').set(bearer(client.token)).send({ phone: '123' }).expect(400)
    expect(Object.keys(res.body.fieldErrors)).toEqual(['phone'])
  })
})
