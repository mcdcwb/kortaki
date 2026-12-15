import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, book, createBusinessWithTeam, createClient, newCpf } from './helpers.js'

// "Agora": segunda-feira, 07/12/2026, 10:00 em São Paulo.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T13:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

const TOMORROW = '2026-12-08'

describe('visitante que cria conta no meio do agendamento', () => {
  it('horário ainda livre: depois do cadastro, agenda o que tinha escolhido', async () => {
    const biz = await createBusinessWithTeam()
    const free = (await api().get(`/public/establishments/${biz.slug}/availability`).query({
      serviceIds: biz.corte,
      professionalId: biz.ze,
      date: TOMORROW,
    })).body.times as string[]
    expect(free).toContain('10:00')

    const signUp = await api()
      .post('/auth/register/client')
      .send({ name: 'Visitante', email: 'visitante@teste.com', phone: '41988887777', cpf: newCpf(), password: 'senha12345' })
      .expect(201)

    await book(signUp.body.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '10:00' }).expect(201)
  })

  it('horário ocupado enquanto criava a conta: some dos livres e o agendamento é recusado', async () => {
    const biz = await createBusinessWithTeam()
    const availability = () =>
      api()
        .get(`/public/establishments/${biz.slug}/availability`)
        .query({ serviceIds: biz.corte, professionalId: biz.ze, date: TOMORROW })

    // O visitante escolhe Zé, amanhã, 10:00, e vai criar a conta...
    expect((await availability()).body.times).toContain('10:00')

    // ...nesse meio tempo, outra pessoa marca o mesmo horário
    const other = await createClient()
    await book(other.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '10:00' }).expect(201)

    const signUp = await api()
      .post('/auth/register/client')
      .send({ name: 'Visitante', email: 'visitante2@teste.com', phone: '41988887777', cpf: newCpf(), password: 'senha12345' })
      .expect(201)

    // A tela de confirmação confere a lista de livres ao abrir: o horário já não está lá
    expect((await availability()).body.times).not.toContain('10:00')
    // E se tentar mesmo assim, a API recusa (a tela leva para escolher outro horário)
    await book(signUp.body.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '10:00' }).expect(409)
    // "Qualquer um": a Ana ainda está livre nesse horário
    await book(signUp.body.token, { serviceId: biz.corte, professionalId: null, date: TOMORROW, time: '10:00' }).expect(201)
  })
})
