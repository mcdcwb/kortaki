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
const AFTER_TOMORROW = '2026-12-09'

const at = (date: string, time: string) => vi.setSystemTime(new Date(`${date}T${time}:00-03:00`))

describe('agenda do dono', () => {
  it('lista o dia no fuso do estabelecimento (22:00 em SP já é o dia seguinte em UTC)', async () => {
    const biz = await createBusinessWithTeam('Barbearia Noturna', { opensAt: '09:00', closesAt: '23:00' })
    const client = await createClient()
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '09:00' }).expect(201)
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ana, date: TOMORROW, time: '22:00' }).expect(201)

    const res = await api().get('/owner/appointments').query({ date: TOMORROW }).set(biz.auth).expect(200)
    expect(res.body.date).toBe(TOMORROW)
    expect(res.body.appointments.map((a: { startsAt: string }) => a.startsAt)).toEqual([
      '2026-12-08T12:00:00.000Z',
      '2026-12-09T01:00:00.000Z', // 22:00 em São Paulo
    ])
    expect(res.body.appointments[0]).toMatchObject({
      client: { name: 'Cliente Teste', phone: '41988887777' },
      services: [{ name: 'Corte' }],
      professional: { name: 'Zé' },
    })

    const next = await api().get('/owner/appointments').query({ date: AFTER_TOMORROW }).set(biz.auth).expect(200)
    expect(next.body.appointments).toHaveLength(0)
  })

  it('sem data mostra hoje; filtra por profissional', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: TODAY, time: '11:00' }).expect(201)
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ana, date: TODAY, time: '11:00' }).expect(201)

    const all = await api().get('/owner/appointments').set(biz.auth).expect(200)
    expect(all.body).toMatchObject({ date: TODAY, today: TODAY })
    expect(all.body.appointments).toHaveLength(2)

    const onlyAna = await api().get('/owner/appointments').query({ professionalId: biz.ana }).set(biz.auth).expect(200)
    expect(onlyAna.body.appointments.map((a: { professional: { name: string } }) => a.professional.name)).toEqual(['Ana'])

    await api().get('/owner/appointments').query({ date: '2026-13-01' }).set(biz.auth).expect(400)
  })

  it('cancela antes de começar; cancelado não muda mais', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const { body } = await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '09:00' })
    const setStatus = (status: string) => api().patch(`/owner/appointments/${body.appointment.id}`).set(biz.auth).send({ status })

    // Ainda não começou: não dá para marcar como concluído
    expect((await setStatus('COMPLETED').expect(400)).body.message).toMatch(/depois que o horário começar/)

    expect((await setStatus('CANCELLED').expect(200)).body.appointment.status).toBe('CANCELLED')
    await setStatus('COMPLETED').expect(400)
    await setStatus('CONFIRMED').expect(400) // não existe "descancelar"
  })

  it('concluído e não compareceu só depois de começar; dá para trocar entre eles', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const { body } = await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '09:00' })
    const setStatus = (status: string) => api().patch(`/owner/appointments/${body.appointment.id}`).set(biz.auth).send({ status })

    at(TOMORROW, '09:10') // começou, ainda não terminou
    await setStatus('NO_SHOW').expect(200)
    expect((await setStatus('COMPLETED').expect(200)).body.appointment.status).toBe('COMPLETED')
    // Finalizado não pode ser cancelado
    await setStatus('CANCELLED').expect(400)
  })

  it('não cancela depois que terminou', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const { body } = await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '09:00' })

    at(TOMORROW, '09:40')
    const res = await api().patch(`/owner/appointments/${body.appointment.id}`).set(biz.auth).send({ status: 'CANCELLED' })
    expect(res.status).toBe(400)
    expect(res.body.message).toMatch(/já terminou/)
  })

  it('um dono não vê nem altera agendamento de outro', async () => {
    const a = await createBusinessWithTeam('Barbearia A')
    const b = await createBusinessWithTeam('Barbearia B')
    const client = await createClient()
    const { body } = await book(client.token, { serviceId: a.corte, professionalId: a.ze, date: TOMORROW, time: '09:00' })

    const list = await api().get('/owner/appointments').query({ date: TOMORROW }).set(b.auth).expect(200)
    expect(list.body.appointments).toHaveLength(0)
    await api().patch(`/owner/appointments/${body.appointment.id}`).set(b.auth).send({ status: 'CANCELLED' }).expect(404)
    await api().get('/owner/appointments').set(bearer(client.token)).expect(403)
  })
})
