import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { joinServiceNames, totalDuration } from '../src/lib/appointment-services.js'
import { api, bearer, book, createBusinessWithTeam, createClient } from './helpers.js'

// "Agora" fixo: segunda-feira, 07/12/2026, 10:00 em São Paulo (13:00 UTC).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T13:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

const TOMORROW = '2026-12-08' // terça, 09:00–18:00 com almoço 12:00–13:00

/**
 * Corte (30 min, 5 de limpeza, R$ 45): Zé e Ana.
 * Barba (30 min, 10 de limpeza, R$ 30): só o Zé.
 * Sobrancelha (15 min, 5 de limpeza, R$ 20): só a Ana.
 * Na lista (por nome): Barba, Corte, Sobrancelha.
 */
async function setup() {
  const biz = await createBusinessWithTeam()
  await api().patch(`/owner/services/${biz.corte}`).set(biz.auth).send({ cleanupMinutes: 5 }).expect(200)
  const create = async (name: string, priceCents: number, durationMinutes: number, cleanupMinutes: number, pro: string) =>
    (
      await api()
        .post('/owner/services')
        .set(biz.auth)
        .send({ name, priceCents, durationMinutes, cleanupMinutes, professionalIds: [pro] })
        .expect(201)
    ).body.service.id as string
  const barba = await create('Barba', 3000, 30, 10, biz.ze)
  const sobrancelha = await create('Sobrancelha', 2000, 15, 5, biz.ana)
  return { ...biz, barba, sobrancelha }
}

async function freeTimes(slug: string, query: Record<string, string>) {
  const res = await api().get(`/public/establishments/${slug}/availability`).query(query).expect(200)
  return res.body.times as string[]
}

const bookMany = (token: string, serviceIds: string[], professionalId: string | null, time: string, date = TOMORROW) =>
  api().post('/appointments').set(bearer(token)).send({ serviceIds, professionalId, date, time })

describe('duração de vários serviços', () => {
  it('soma as durações; a limpeza só conta no último', () => {
    const corte = { durationMinutes: 30, cleanupMinutes: 5 }
    const barba = { durationMinutes: 30, cleanupMinutes: 10 }
    expect(totalDuration([corte])).toBe(30) // um serviço só: como hoje
    expect(totalDuration([barba, corte])).toBe(50) // 30 − 10 + 30
    expect(totalDuration([corte, barba])).toBe(55) // 30 − 5 + 30
    expect(totalDuration([barba, corte, { durationMinutes: 15, cleanupMinutes: 0 }])).toBe(60) // 20 + 25 + 15
  })

  it('junta os nomes para os textos', () => {
    expect(joinServiceNames(['Corte'])).toBe('Corte')
    expect(joinServiceNames(['Barba', 'Corte'])).toBe('Barba e Corte')
    expect(joinServiceNames(['Barba', 'Corte', 'Sobrancelha'])).toBe('Barba, Corte e Sobrancelha')
  })
})

describe('agendar vários serviços', () => {
  it('um agendamento só, na ordem da lista, com a duração e o valor totais', async () => {
    const biz = await setup()
    const client = await createClient()

    // Escolhidos fora de ordem: a lista do estabelecimento manda (Barba antes de Corte)
    const res = await bookMany(client.token, [biz.corte, biz.barba], biz.ze, '09:00').expect(201)
    expect(res.body.appointment).toMatchObject({
      startsAt: '2026-12-08T12:00:00.000Z',
      endsAt: '2026-12-08T12:50:00.000Z', // 50 min: a limpeza da barba não conta
      priceCents: 7500,
      payAtPlaceCents: 7500,
      services: [
        { name: 'Barba', priceCents: 3000, planName: null },
        { name: 'Corte', priceCents: 4500, planName: null },
      ],
    })

    // Para o dono, também é um agendamento só
    const agenda = await api().get('/owner/appointments').query({ date: TOMORROW }).set(biz.auth).expect(200)
    expect(agenda.body.appointments).toHaveLength(1)
    expect(agenda.body.appointments[0].services.map((s: { name: string }) => s.name)).toEqual(['Barba', 'Corte'])

    // "Adicionar à agenda": um evento só, com os dois serviços
    const ics = (await api().get(res.body.appointment.calendarPath).expect(200)).text.replace(/\r\n /g, '')
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(ics).toContain('SUMMARY:Barba e Corte com Zé')
    expect(ics).toContain('DTEND:20261208T125000Z')
  })

  it('só aparecem os profissionais que fazem todos os serviços', async () => {
    const biz = await setup()
    const client = await createClient()

    // Barba + Corte: só o Zé faz os dois. A Ana não pode ser escolhida
    await api()
      .get(`/public/establishments/${biz.slug}/availability`)
      .query({ serviceIds: `${biz.barba},${biz.corte}`, professionalId: biz.ana, date: TOMORROW })
      .expect(404)
    await bookMany(client.token, [biz.barba, biz.corte], biz.ana, '09:00').expect(404)

    // "Qualquer um" também só considera o Zé: com ele ocupado às 09:00, o horário some,
    // mesmo com a Ana livre
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '09:00' }).expect(201)
    const any = await freeTimes(biz.slug, { serviceIds: `${biz.barba},${biz.corte}`, date: TOMORROW })
    expect(any).not.toContain('09:00')
    expect(any).toContain('09:30')
    const res = await bookMany(client.token, [biz.barba, biz.corte], null, '09:30').expect(201)
    expect(res.body.appointment.professional.name).toBe('Zé')

    // Ninguém faz Barba e Sobrancelha: nenhum horário
    expect(await freeTimes(biz.slug, { serviceIds: `${biz.barba},${biz.sobrancelha}`, date: TOMORROW })).toEqual([])
  })

  it('os horários livres usam a duração total', async () => {
    const biz = await setup()
    const both = { serviceIds: `${biz.barba},${biz.corte}`, professionalId: biz.ze, date: TOMORROW } // 50 min
    const alone = { serviceIds: biz.corte, professionalId: biz.ze, date: TOMORROW } // 30 min

    // Almoço às 12:00: 11:15 + 50 min passaria do almoço; sozinho, 11:30 cabe
    const times = await freeTimes(biz.slug, both)
    expect(times).toContain('11:00')
    expect(times).not.toContain('11:15')
    expect(await freeTimes(biz.slug, alone)).toContain('11:30')

    // Fecha às 18:00: 17:00 + 50 = 17:50 cabe; 17:15 não
    expect(times).toContain('17:00')
    expect(times).not.toContain('17:15')
    expect(await freeTimes(biz.slug, alone)).toContain('17:30')

    // Um agendamento de 10:00 a 10:50 ocupa o horário inteiro
    const client = await createClient()
    await bookMany(client.token, [biz.barba, biz.corte], biz.ze, '10:00').expect(201)
    const after = await freeTimes(biz.slug, alone)
    expect(after).not.toContain('10:30')
    expect(after).not.toContain('10:45')
    expect(after).toContain('09:30') // 09:30–10:00 ainda cabe
  })

  it('até 4 serviços, sem repetir', async () => {
    const biz = await setup()
    const client = await createClient()

    const repeated = await bookMany(client.token, [biz.corte, biz.corte], null, '09:00').expect(400)
    expect(repeated.body.fieldErrors.serviceIds).toBe('O mesmo serviço foi escolhido duas vezes')
    const five = await bookMany(client.token, ['a', 'b', 'c', 'd', 'e'], null, '09:00').expect(400)
    expect(five.body.fieldErrors.serviceIds).toBe('Escolha no máximo 4 serviços')
    await bookMany(client.token, [], null, '09:00').expect(400)
  })

  it('serviços de outro estabelecimento não entram', async () => {
    const biz = await setup()
    const other = await createBusinessWithTeam('Salão da Ana')
    const client = await createClient()
    await bookMany(client.token, [biz.corte, other.corte], null, '09:00').expect(400)
  })

  it('dois clientes no mesmo horário: só um consegue', async () => {
    const biz = await setup()
    const [bia, caio] = await Promise.all([createClient(), createClient()])

    const results = await Promise.all([
      bookMany(bia.token, [biz.barba, biz.corte], biz.ze, '10:00'),
      bookMany(caio.token, [biz.barba, biz.corte], biz.ze, '10:15'), // se sobrepõe ao das 10:00
    ])
    expect(results.map((r) => r.status).sort()).toEqual([201, 409])
  })

  it('cancelar, concluir e avaliar valem para o agendamento inteiro', async () => {
    const biz = await setup()
    const client = await createClient()
    const { id } = (await bookMany(client.token, [biz.barba, biz.corte], biz.ze, '09:00').expect(201)).body.appointment

    vi.setSystemTime(new Date('2026-12-08T13:00:00Z')) // terminou às 09:50
    const done = await api().patch(`/owner/appointments/${id}`).set(biz.auth).send({ status: 'COMPLETED' }).expect(200)
    expect(done.body.appointment.status).toBe('COMPLETED')

    // Uma avaliação para o agendamento (não uma por serviço)
    const pending = await api().get('/reviews/pending').set(bearer(client.token)).expect(200)
    expect(pending.body.appointment).toMatchObject({ id, serviceName: 'Barba e Corte' })
    await api().post('/reviews').set(bearer(client.token)).send({ appointmentId: id, rating: 5 }).expect(201)
    await api().post('/reviews').set(bearer(client.token)).send({ appointmentId: id, rating: 4 }).expect(409)
    const page = await api().get(`/public/establishments/${biz.slug}`).expect(200)
    expect(page.body.latestReviews[0].serviceName).toBe('Barba e Corte')
  })

  it('cancelar libera o horário inteiro', async () => {
    const biz = await setup()
    const client = await createClient()
    const { id } = (await bookMany(client.token, [biz.barba, biz.corte], biz.ze, '10:00').expect(201)).body.appointment
    const query = { serviceIds: biz.corte, professionalId: biz.ze, date: TOMORROW }
    expect(await freeTimes(biz.slug, query)).not.toContain('10:30')

    const res = await api().post(`/appointments/${id}/cancel`).set(bearer(client.token)).expect(200)
    expect(res.body.appointment).toMatchObject({ status: 'CANCELLED', services: [{ name: 'Barba' }, { name: 'Corte' }] })
    expect(await freeTimes(biz.slug, query)).toEqual(expect.arrayContaining(['10:00', '10:15', '10:30']))
  })
})

describe('tempo de limpeza no cadastro do serviço', () => {
  it('começa em 0 e não pode passar da duração', async () => {
    const biz = await createBusinessWithTeam()
    const page = await api().get(`/public/establishments/${biz.slug}`).expect(200)
    expect(page.body.services[0]).toMatchObject({ durationMinutes: 30, cleanupMinutes: 0 })

    const tooLong = await api()
      .post('/owner/services')
      .set(biz.auth)
      .send({ name: 'Barba', priceCents: 3000, durationMinutes: 20, cleanupMinutes: 25 })
      .expect(400)
    expect(tooLong.body.fieldErrors.cleanupMinutes).toBe('O tempo de limpeza não pode ser maior que a duração')

    // Também ao diminuir só a duração depois
    await api().patch(`/owner/services/${biz.corte}`).set(biz.auth).send({ cleanupMinutes: 10 }).expect(200)
    await api().patch(`/owner/services/${biz.corte}`).set(biz.auth).send({ durationMinutes: 5 }).expect(400)
    await api().patch(`/owner/services/${biz.corte}`).set(biz.auth).send({ durationMinutes: 10 }).expect(200)
  })
})
