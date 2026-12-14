import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shortName } from '../src/lib/reviews.js'
import { prisma } from '../src/lib/prisma.js'
import { api, bearer, book, createBusinessWithTeam, createClient } from './helpers.js'

// "Agora" começa em segunda-feira, 07/12/2026, 10:00 em São Paulo.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T13:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

const at = (date: string, time: string) => vi.setSystemTime(new Date(`${date}T${time}:00-03:00`))

type Business = Awaited<ReturnType<typeof createBusinessWithTeam>>

/** Books Tuesday 09:00 and moves the clock to after it. `complete` = the owner marks "Concluído". */
async function pastAppointment(biz: Business, clientToken: string, { complete = true, time = '09:00' } = {}) {
  const res = await book(clientToken, { serviceId: biz.corte, professionalId: biz.ze, date: '2026-12-08', time })
    .expect(201)
  at('2026-12-08', '18:00')
  if (complete) await api().patch(`/owner/appointments/${res.body.appointment.id}`).set(biz.auth).send({ status: 'COMPLETED' }).expect(200)
  return res.body.appointment.id as string
}

/**
 * Moves the booking `days` back in time (the login only lasts 7 days, so the
 * clock can't jump a whole month ahead).
 */
async function moveBack(appointmentId: string, days: number, minutes = 0) {
  const shift = (days * 24 * 60 + minutes) * 60_000
  const { startsAt, endsAt } = await prisma.appointment.findUniqueOrThrow({ where: { id: appointmentId } })
  await prisma.appointment.update({
    where: { id: appointmentId },
    data: { startsAt: new Date(startsAt.getTime() - shift), endsAt: new Date(endsAt.getTime() - shift) },
  })
}

const review = (token: string, body: object) => api().post('/reviews').set(bearer(token)).send(body)

describe('avaliações: cliente', () => {
  it('avalia um atendimento concluído e aparece na página do estabelecimento', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const appointmentId = await pastAppointment(biz, client.token)

    const res = await review(client.token, { appointmentId, rating: 5, comment: '  Ótimo corte!  ' }).expect(201)
    expect(res.body.review).toMatchObject({ rating: 5, comment: 'Ótimo corte!', reply: null })

    const page = await api().get(`/public/establishments/${biz.slug}`).expect(200)
    expect(page.body.rating).toEqual({ average: 5, count: 1 })
    expect(page.body.latestReviews[0]).toMatchObject({
      rating: 5,
      comment: 'Ótimo corte!',
      clientName: 'Cliente T.', // primeiro nome + inicial do sobrenome
      serviceName: 'Corte',
    })
    // Nunca expõe o nome completo nem dados do cliente
    expect(JSON.stringify(page.body.latestReviews)).not.toContain('Cliente Teste')
  })

  it('quem não teve atendimento concluído não avalia', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()

    // Ainda não aconteceu
    const future = await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: '2026-12-08', time: '10:00' })
    await review(client.token, { appointmentId: future.body.appointment.id, rating: 5 }).expect(400)

    // Já passou, mas o dono não marcou como concluído
    const notCompleted = await pastAppointment(biz, client.token, { complete: false, time: '11:00' })
    const res = await review(client.token, { appointmentId: notCompleted, rating: 4 }).expect(400)
    expect(res.body.message).toBe('Só dá para avaliar um atendimento concluído.')

    // Não compareceu
    await api().patch(`/owner/appointments/${notCompleted}`).set(biz.auth).send({ status: 'NO_SHOW' }).expect(200)
    await review(client.token, { appointmentId: notCompleted, rating: 4 }).expect(400)
  })

  it('não avalia o agendamento de outra pessoa', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const other = await createClient()
    const appointmentId = await pastAppointment(biz, client.token)

    await review(other.token, { appointmentId, rating: 1 }).expect(404)
    // Dono também não avalia
    await review(biz.token, { appointmentId, rating: 5 }).expect(403)
  })

  it('ninguém avalia duas vezes o mesmo agendamento', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const appointmentId = await pastAppointment(biz, client.token)

    await review(client.token, { appointmentId, rating: 5 }).expect(201)
    const again = await review(client.token, { appointmentId, rating: 1 }).expect(409)
    expect(again.body.message).toBe('Você já avaliou este atendimento.')

    // Duas ao mesmo tempo: o banco guarda só uma
    await prisma.review.deleteMany()
    const results = await Promise.all([
      review(client.token, { appointmentId, rating: 5 }),
      review(client.token, { appointmentId, rating: 4 }),
    ])
    expect(results.map((r) => r.status).sort()).toEqual([201, 409])
    expect(await prisma.review.count()).toBe(1)
  })

  it('nota de 1 a 5 e comentário de até 500 caracteres', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const appointmentId = await pastAppointment(biz, client.token)

    await review(client.token, { appointmentId, rating: 0 }).expect(400)
    await review(client.token, { appointmentId, rating: 6 }).expect(400)
    await review(client.token, { appointmentId, rating: 4.5 }).expect(400)
    await review(client.token, { appointmentId, rating: 3, comment: 'a'.repeat(501) }).expect(400)
    const ok = await review(client.token, { appointmentId, rating: 3, comment: 'a'.repeat(500) }).expect(201)
    expect(ok.body.review.comment).toHaveLength(500)
  })

  it('avalia até 30 dias depois do atendimento', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const appointmentId = await pastAppointment(biz, client.token) // terminou às 09:30, agora são 18:00

    await moveBack(appointmentId, 29, 30) // terminou há 29 dias e 9 horas
    const pending = await api().get('/reviews/pending').set(bearer(client.token)).expect(200)
    expect(pending.body.appointment.id).toBe(appointmentId)

    await moveBack(appointmentId, 1) // agora há 30 dias e 9 horas
    const late = await review(client.token, { appointmentId, rating: 5 }).expect(400)
    expect(late.body.message).toContain('prazo')
    expect((await api().get('/reviews/pending').set(bearer(client.token))).body.appointment).toBeNull()
  })

  it('edita e apaga a própria avaliação; não mexe na dos outros', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const other = await createClient()
    const appointmentId = await pastAppointment(biz, client.token)
    const id = (await review(client.token, { appointmentId, rating: 2, comment: 'Demorou' }).expect(201)).body.review.id

    await api().patch(`/reviews/${id}`).set(bearer(other.token)).send({ rating: 1 }).expect(404)
    await api().delete(`/reviews/${id}`).set(bearer(other.token)).expect(404)

    const edited = await api().patch(`/reviews/${id}`).set(bearer(client.token)).send({ rating: 4, comment: '' }).expect(200)
    expect(edited.body.review).toMatchObject({ rating: 4, comment: null })

    // Depois de apagar, pode avaliar de novo (dentro do prazo)
    await api().delete(`/reviews/${id}`).set(bearer(client.token)).expect(204)
    const again = (await review(client.token, { appointmentId, rating: 5 }).expect(201)).body.review.id

    // Passou o prazo: não edita mais, mas ainda pode apagar
    await moveBack(appointmentId, 31)
    await api().patch(`/reviews/${again}`).set(bearer(client.token)).send({ rating: 1 }).expect(400)
    await api().delete(`/reviews/${again}`).set(bearer(client.token)).expect(204)
    expect(await prisma.review.count()).toBe(0)
  })

  it('card do início: o atendimento concluído mais recente ainda não avaliado', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()

    const empty = await api().get('/reviews/pending').set(bearer(client.token)).expect(200)
    expect(empty.body.appointment).toBeNull()

    const first = await pastAppointment(biz, client.token, { time: '09:00' })
    at('2026-12-08', '08:00')
    const second = await pastAppointment(biz, client.token, { time: '14:00' })

    const pending = await api().get('/reviews/pending').set(bearer(client.token)).expect(200)
    expect(pending.body.appointment).toMatchObject({ id: second, establishment: { name: 'Barbearia do Zé' } })

    await review(client.token, { appointmentId: second, rating: 5 }).expect(201)
    expect((await api().get('/reviews/pending').set(bearer(client.token))).body.appointment.id).toBe(first)

    await review(client.token, { appointmentId: first, rating: 5 }).expect(201)
    expect((await api().get('/reviews/pending').set(bearer(client.token))).body.appointment).toBeNull()
  })

  it('o histórico diz se ainda dá para avaliar e traz a avaliação', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const appointmentId = await pastAppointment(biz, client.token)
    await review(client.token, { appointmentId, rating: 4 }).expect(201)

    const list = await api().get('/appointments').set(bearer(client.token)).expect(200)
    expect(list.body.past[0]).toMatchObject({ canReview: true, review: { rating: 4 } })

    await moveBack(appointmentId, 31)
    const later = await api().get('/appointments').set(bearer(client.token)).expect(200)
    expect(later.body.past[0].canReview).toBe(false)
  })
})

describe('avaliações: dono', () => {
  it('vê a média e a lista, responde uma vez e edita a resposta', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const a = await pastAppointment(biz, client.token, { time: '09:00' })
    at('2026-12-08', '08:00')
    const b = await pastAppointment(biz, client.token, { time: '10:00' })
    await review(client.token, { appointmentId: a, rating: 5 }).expect(201)
    const id = (await review(client.token, { appointmentId: b, rating: 2, comment: 'Atrasou' }).expect(201)).body.review.id

    const list = await api().get('/owner/reviews').set(biz.auth).expect(200)
    expect(list.body.summary).toEqual({ average: 3.5, count: 2 })
    expect(list.body.reviews).toHaveLength(2)
    expect(list.body.reviews[0]).toMatchObject({ clientName: 'Cliente Teste', serviceName: 'Corte' })

    await api().put(`/owner/reviews/${id}/reply`).set(biz.auth).send({ reply: '   ' }).expect(400)
    await api().put(`/owner/reviews/${id}/reply`).set(biz.auth).send({ reply: 'Desculpe!' }).expect(200)
    const edited = await api().put(`/owner/reviews/${id}/reply`).set(biz.auth).send({ reply: 'Desculpe, Cliente!' }).expect(200)
    expect(edited.body.review.reply).toBe('Desculpe, Cliente!')

    const page = await api().get(`/public/establishments/${biz.slug}/reviews`).expect(200)
    expect(page.body.reviews.find((r: { id: string }) => r.id === id).reply).toBe('Desculpe, Cliente!')
    expect(page.body).toMatchObject({ rating: { average: 3.5, count: 2 }, hasMore: false })
  })

  it('um dono não responde avaliação de outro estabelecimento', async () => {
    const biz = await createBusinessWithTeam()
    const otherBiz = await createBusinessWithTeam('Salão da Ana')
    const client = await createClient()
    const appointmentId = await pastAppointment(biz, client.token)
    const id = (await review(client.token, { appointmentId, rating: 5 }).expect(201)).body.review.id

    await api().put(`/owner/reviews/${id}/reply`).set(otherBiz.auth).send({ reply: 'Oi' }).expect(404)
    expect((await api().get('/owner/reviews').set(otherBiz.auth)).body.reviews).toHaveLength(0)
    // Cliente não usa a rota do dono
    await api().put(`/owner/reviews/${id}/reply`).set(bearer(client.token)).send({ reply: 'Oi' }).expect(403)
  })

  it('o dono não apaga avaliações, nem tirando o "Concluído" do atendimento', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const appointmentId = await pastAppointment(biz, client.token)
    const id = (await review(client.token, { appointmentId, rating: 1 }).expect(201)).body.review.id

    await api().delete(`/owner/reviews/${id}`).set(biz.auth).expect(404)
    await api().delete(`/reviews/${id}`).set(biz.auth).expect(403)
    const res = await api().patch(`/owner/appointments/${appointmentId}`).set(biz.auth).send({ status: 'NO_SHOW' }).expect(400)
    expect(res.body.message).toContain('avaliado')
    expect(await prisma.review.count()).toBe(1)
  })
})

describe('nome na avaliação', () => {
  it('primeiro nome e inicial do sobrenome', () => {
    expect(shortName('Lucas Almeida')).toBe('Lucas A.')
    expect(shortName('Maria da Silva Souza')).toBe('Maria S.')
    expect(shortName('  Ana  ')).toBe('Ana')
  })
})
