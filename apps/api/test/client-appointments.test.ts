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
      service: { name: 'Corte' },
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

  it('lista os estabelecimentos onde agendou, do mais recente, sem repetir', async () => {
    const a = await createBusinessWithTeam('Barbearia A')
    const b = await createBusinessWithTeam('Salão B')
    const client = await createClient()
    const bookAt = (biz: typeof a, time: string) => {
      vi.setSystemTime(new Date(Date.now() + 60_000)) // um minuto depois do anterior
      return book(client.token, { serviceId: biz.corte, professionalId: null, date: TOMORROW, time }).expect(201)
    }

    await bookAt(a, '09:00')
    await bookAt(b, '09:00')
    await bookAt(a, '10:00')

    const res = await api().get('/appointments/recent-establishments').set(bearer(client.token)).expect(200)
    expect(res.body.establishments.map((e: { name: string }) => e.name)).toEqual(['Barbearia A', 'Salão B'])
    expect(res.body.establishments[0]).toMatchObject({ slug: a.slug })
    expect(res.body.establishments[0].id).toBeUndefined()
  })
})

describe('perfil', () => {
  it('edita nome e celular; o email não muda', async () => {
    const client = await createClient()

    const res = await api()
      .patch('/auth/me')
      .set(bearer(client.token))
      .send({ name: '  Maria Souza ', phone: '(41) 98888-1111', email: 'outro@teste.com' })
      .expect(200)

    expect(res.body.user).toMatchObject({ name: 'Maria Souza', phone: '41988881111', email: client.user.email })

    const me = await api().get('/auth/me').set(bearer(client.token)).expect(200)
    expect(me.body.user.name).toBe('Maria Souza')
  })

  it('valida nome e celular', async () => {
    const client = await createClient()
    const res = await api().patch('/auth/me').set(bearer(client.token)).send({ name: 'A', phone: '123' }).expect(400)
    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['name', 'phone'])
  })
})
