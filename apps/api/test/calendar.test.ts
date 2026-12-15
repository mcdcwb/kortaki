import { describe, expect, it } from 'vitest'
import { buildIcs } from '../src/lib/calendar.js'
import { addDays, nowInZone, weekdayOf } from '../src/lib/timezone.js'
import { api, bearer, book, createBusinessWithTeam, createClient } from './helpers.js'

/** Booking at 10:00 on the next open day, with the .ics link. */
async function bookOne() {
  const business = await createBusinessWithTeam('Barbearia do Zé')
  await api()
    .patch('/owner/establishment')
    .set(business.auth)
    .send({ zipCode: '80000-000', street: 'Rua das Flores', number: '100', neighborhood: 'Centro', city: 'Curitiba', state: 'PR' })
    .expect(200)
  const client = await createClient()

  let day = addDays(nowInZone(new Date(), 'America/Sao_Paulo').date, 1)
  if (weekdayOf(day) === 0) day = addDays(day, 1)
  const res = await book(client.token, { serviceId: business.corte, professionalId: business.ze, date: day, time: '10:00' }).expect(201)
  return { client, appointment: res.body.appointment }
}

describe('adicionar à agenda (.ics)', () => {
  it('o agendamento vem com o link do arquivo, que abre sem login', async () => {
    const { client, appointment } = await bookOne()
    expect(appointment.calendarPath.startsWith(`/calendar/${appointment.id}.ics?sig=`)).toBe(true)

    // The list also has it
    const list = await api().get('/appointments').set(bearer(client.token)).expect(200)
    expect(list.body.upcoming[0].calendarPath).toBe(appointment.calendarPath)

    const res = await api().get(appointment.calendarPath).expect(200)
    expect(res.headers['content-type']).toBe('text/calendar; charset=utf-8')
    const ics = res.text
    expect(ics).toContain('BEGIN:VEVENT')
    expect(ics).toContain('SUMMARY:Corte com Zé - Barbearia do Zé')
    // Endereço completo (com número e bairro), para o mapa do celular achar o lugar
    expect(ics.replace(/\r\n /g, '')).toContain('LOCATION:Rua das Flores\\, 100\\, Centro\\, Curitiba - PR')
    expect(ics).toContain(`DTSTART:${appointment.startsAt.replace(/[-:]/g, '').replace('.000', '')}`)
    expect(ics).toContain('TRIGGER:-P1D')
    expect(ics).toContain('TRIGGER:-PT2H')
  })

  it('assinatura errada ou faltando: não abre', async () => {
    const { appointment } = await bookOne()
    await api().get(`/calendar/${appointment.id}.ics`).expect(404)
    await api().get(`/calendar/${appointment.id}.ics?sig=errada`).expect(404)
  })

  it('agendamento cancelado não gera mais o arquivo', async () => {
    const { client, appointment } = await bookOne()
    await api().post(`/appointments/${appointment.id}/cancel`).set(bearer(client.token)).expect(200)
    await api().get(appointment.calendarPath).expect(410)
  })

  it('segue as regras do formato: linhas com CRLF e no máximo 75 bytes', () => {
    const ics = buildIcs({
      id: 'abc',
      startsAt: new Date('2026-12-14T13:00:00Z'),
      endsAt: new Date('2026-12-14T13:30:00Z'),
      serviceNames: ['Corte degradê navalhado; com acabamento'],
      professional: { name: 'José' },
      establishment: {
        name: 'Barbearia com um nome bem comprido, de verdade',
        street: null,
        number: null,
        complement: null,
        neighborhood: null,
        city: null,
        state: null,
      },
    })

    expect(ics.endsWith('\r\n')).toBe(true)
    const lines = ics.split('\r\n').slice(0, -1)
    for (const line of lines) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
    expect(ics).toContain('DTSTART:20261214T130000Z')
    expect(ics).not.toContain('LOCATION') // no address = no location
    // Unfolded, the title is intact and escaped
    expect(ics.replace(/\r\n /g, '')).toContain(
      'SUMMARY:Corte degradê navalhado\\; com acabamento com José - Barbearia com um nome bem comprido\\, de verdade',
    )
  })
})
