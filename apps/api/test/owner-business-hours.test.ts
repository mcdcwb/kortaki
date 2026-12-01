import { describe, expect, it } from 'vitest'
import { api, bearer, createOwner } from './helpers.js'

const closed = (weekday: number) => ({ weekday, open: false })
const open = (weekday: number, extra: object = {}) => ({
  weekday,
  open: true,
  opensAt: '09:00',
  closesAt: '19:00',
  ...extra,
})

/** Sunday closed, Monday to Friday 9-19 with lunch, Saturday 9-14. */
const week = [
  closed(0),
  open(1, { breakStartsAt: '12:00', breakEndsAt: '13:00' }),
  open(2, { breakStartsAt: '12:00', breakEndsAt: '13:00' }),
  open(3, { breakStartsAt: '12:00', breakEndsAt: '13:00' }),
  open(4, { breakStartsAt: '12:00', breakEndsAt: '13:00' }),
  open(5, { breakStartsAt: '12:00', breakEndsAt: '13:00' }),
  open(6, { closesAt: '14:00' }),
]

/** The week with one day replaced. */
const weekWith = (day: object & { weekday: number }) => week.map((d) => (d.weekday === day.weekday ? day : d))

describe('horário de funcionamento', () => {
  it('começa com todos os dias fechados', async () => {
    const { token } = await createOwner()
    const res = await api().get('/owner/business-hours').set(bearer(token)).expect(200)

    expect(res.body.days).toHaveLength(7)
    expect(res.body.days.every((d: { open: boolean }) => !d.open)).toBe(true)
  })

  it('salva a semana inteira e substitui a anterior', async () => {
    const { token } = await createOwner()

    const saved = await api().put('/owner/business-hours').set(bearer(token)).send({ days: week }).expect(200)
    expect(saved.body.days[0]).toMatchObject({ weekday: 0, open: false, opensAt: null })
    expect(saved.body.days[1]).toMatchObject({
      weekday: 1,
      open: true,
      opensAt: '09:00',
      closesAt: '19:00',
      breakStartsAt: '12:00',
      breakEndsAt: '13:00',
    })
    expect(saved.body.days[6]).toMatchObject({ open: true, closesAt: '14:00', breakStartsAt: null })

    // Close Saturday
    await api()
      .put('/owner/business-hours')
      .set(bearer(token))
      .send({ days: weekWith(closed(6)) })
      .expect(200)

    const res = await api().get('/owner/business-hours').set(bearer(token)).expect(200)
    expect(res.body.days[6].open).toBe(false)
    expect(res.body.days.filter((d: { open: boolean }) => d.open)).toHaveLength(5)

    const setup = await api().get('/owner/establishment').set(bearer(token)).expect(200)
    expect(setup.body.setup.businessHours).toBe(5)
  })

  it.each([
    ['fechamento antes da abertura', open(1, { opensAt: '18:00', closesAt: '09:00' }), 'days.1.closesAt'],
    ['dia aberto sem horário', { weekday: 1, open: true }, 'days.1.opensAt'],
    ['horário inválido', open(1, { opensAt: '25:00' }), 'days.1.opensAt'],
    ['intervalo só com início', open(1, { breakStartsAt: '12:00' }), 'days.1.breakEndsAt'],
    ['intervalo invertido', open(1, { breakStartsAt: '13:00', breakEndsAt: '12:00' }), 'days.1.breakEndsAt'],
    ['intervalo fora do horário', open(1, { breakStartsAt: '08:00', breakEndsAt: '10:00' }), 'days.1.breakStartsAt'],
  ])('recusa %s', async (_name, day, field) => {
    const { token } = await createOwner()
    const res = await api()
      .put('/owner/business-hours')
      .set(bearer(token))
      .send({ days: weekWith(day as { weekday: number }) })
      .expect(400)

    expect(res.body.fieldErrors[field]).toBeDefined()
  })

  it('exige os 7 dias, sem repetir', async () => {
    const { token } = await createOwner()
    await api().put('/owner/business-hours').set(bearer(token)).send({ days: week.slice(0, 6) }).expect(400)
    await api()
      .put('/owner/business-hours')
      .set(bearer(token))
      .send({ days: [...week.slice(0, 6), closed(1)] })
      .expect(400)
  })

  it('cada dono tem o próprio horário', async () => {
    const ownerA = await createOwner('Barbearia A')
    const ownerB = await createOwner('Barbearia B')

    await api().put('/owner/business-hours').set(bearer(ownerA.token)).send({ days: week }).expect(200)

    const resB = await api().get('/owner/business-hours').set(bearer(ownerB.token)).expect(200)
    expect(resB.body.days.every((d: { open: boolean }) => !d.open)).toBe(true)
  })
})
