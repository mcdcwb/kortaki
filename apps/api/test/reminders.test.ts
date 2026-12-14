import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import type { PushMessage, PushSender, SendResult } from '../src/lib/push.js'
import { sendDueReminders } from '../src/lib/reminders.js'
import { addDays, nowInZone, weekdayOf } from '../src/lib/timezone.js'
import { api, bearer, book, createBusinessWithTeam, createClient, createOwner } from './helpers.js'

// The real sender would call Google/Apple: the HTTP route test uses this fake instead
vi.mock('../src/lib/push.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/lib/push.js')>()
  return { ...original, sendPush: vi.fn(async () => 'sent' as const) }
})

const HOUR = 60 * 60 * 1000
const CRON = { Authorization: 'Bearer segredo-dos-testes-com-mais-de-20-letras' }

let deviceCounter = 0
const newDevice = () => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/aparelho-${++deviceCounter}`,
  keys: { p256dh: 'chave-p256dh', auth: 'chave-auth' },
})

/** Fake sender: keeps what would be sent and answers "result". */
function fakeSender(result: SendResult = 'sent') {
  const sent: { endpoint: string; message: PushMessage; urgent: boolean }[] = []
  const send: PushSender = async (target, message, options) => {
    sent.push({ endpoint: target.endpoint, message, urgent: options.urgent })
    return result
  }
  return { send, sent }
}

/** Client with notifications on, booked at 10:00 two open days from now. */
async function setup({ withDevice = true } = {}) {
  const business = await createBusinessWithTeam('Barbearia do Zé')
  const client = await createClient()
  if (withDevice) await api().put('/push/subscription').set(bearer(client.token)).send(newDevice()).expect(204)

  let day = addDays(nowInZone(new Date(), 'America/Sao_Paulo').date, 2)
  if (weekdayOf(day) === 0) day = addDays(day, 1) // closed on Sundays
  const res = await book(client.token, { serviceId: business.corte, professionalId: business.ze, date: day, time: '10:00' }).expect(201)

  const appointmentId = res.body.appointment.id as string
  const startsAt = new Date(res.body.appointment.startsAt).getTime()
  return { business, client, appointmentId, startsAt, before: (ms: number) => new Date(startsAt - ms) }
}

describe('lembretes', () => {
  it('manda 1 dia antes e 2 horas antes, cada um uma vez só', async () => {
    const { appointmentId, before } = await setup()
    const fake = fakeSender()

    // 23h before: the "1 day before" one
    expect(await sendDueReminders(before(23 * HOUR), fake.send)).toMatchObject({ reminders: 1, notifications: 1 })
    expect(fake.sent[0].message).toEqual({
      title: 'Lembrete: Corte amanhã às 10:00',
      body: 'Com Zé, em Barbearia do Zé.',
      url: `/agendamentos#agendamento-${appointmentId}`,
      tag: `agendamento-${appointmentId}`,
    })
    expect(fake.sent[0].urgent).toBe(false)

    // Next calls (every 15 min) don't repeat it
    expect((await sendDueReminders(before(22.75 * HOUR), fake.send)).reminders).toBe(0)
    expect((await sendDueReminders(before(3 * HOUR), fake.send)).reminders).toBe(0)

    // 1h45 before: the "2 hours before" one
    expect((await sendDueReminders(before(1.75 * HOUR), fake.send)).reminders).toBe(1)
    expect(fake.sent[1].message.title).toBe('Daqui a pouco: Corte às 10:00')
    expect(fake.sent[1].message.body).toBe('Com Zé, em Barbearia do Zé. Até já!')
    expect(fake.sent[1].urgent).toBe(true)

    expect((await sendDueReminders(before(1.5 * HOUR), fake.send)).reminders).toBe(0)
    expect(fake.sent).toHaveLength(2)
  })

  it('não manda nada antes da hora nem depois que o horário começou', async () => {
    const { before } = await setup()
    const fake = fakeSender()

    expect((await sendDueReminders(before(25 * HOUR), fake.send)).reminders).toBe(0)
    expect((await sendDueReminders(before(-1 * HOUR), fake.send)).reminders).toBe(0)
    expect(fake.sent).toHaveLength(0)
  })

  it('não manda lembrete de agendamento cancelado', async () => {
    const { client, appointmentId, before } = await setup()
    await api().post(`/appointments/${appointmentId}/cancel`).set(bearer(client.token)).expect(200)
    const fake = fakeSender()

    expect((await sendDueReminders(before(23 * HOUR), fake.send)).reminders).toBe(0)
    expect((await sendDueReminders(before(1 * HOUR), fake.send)).reminders).toBe(0)
    expect(fake.sent).toHaveLength(0)
  })

  it('atrasado: se já faltam menos de 2 horas, pula o "1 dia antes" e manda só o de 2 horas', async () => {
    const { before } = await setup()
    const fake = fakeSender()

    expect((await sendDueReminders(before(1 * HOUR), fake.send)).reminders).toBe(1)
    expect((await sendDueReminders(before(0.5 * HOUR), fake.send)).reminders).toBe(0)
    expect(fake.sent.map((s) => s.message.title)).toEqual(['Daqui a pouco: Corte às 10:00'])
  })

  it('não lembra de algo marcado em cima da hora', async () => {
    const { appointmentId, startsAt, before } = await setup()
    const fake = fakeSender()

    // Booked 10h before: no "1 day before", but the "2 hours before" one goes
    await prisma.appointment.update({ where: { id: appointmentId }, data: { createdAt: new Date(startsAt - 10 * HOUR) } })
    expect((await sendDueReminders(before(9 * HOUR), fake.send)).reminders).toBe(0)
    expect((await sendDueReminders(before(1.5 * HOUR), fake.send)).reminders).toBe(1)

    // Booked 1h before: no reminder at all
    const other = await setup()
    await prisma.appointment.update({
      where: { id: other.appointmentId },
      data: { createdAt: new Date(other.startsAt - 1 * HOUR) },
    })
    expect((await sendDueReminders(other.before(0.5 * HOUR), fake.send)).reminders).toBe(0)
  })

  it('cliente sem notificações ativas não recebe; se ativar depois, ainda recebe a tempo', async () => {
    const { client, before } = await setup({ withDevice: false })
    const fake = fakeSender()

    expect((await sendDueReminders(before(23 * HOUR), fake.send)).reminders).toBe(0)

    await api().put('/push/subscription').set(bearer(client.token)).send(newDevice()).expect(204)
    expect((await sendDueReminders(before(22 * HOUR), fake.send)).reminders).toBe(1)
  })

  it('manda para todos os aparelhos do cliente e esquece os que foram desativados', async () => {
    const { client, before } = await setup()
    await api().put('/push/subscription').set(bearer(client.token)).send(newDevice()).expect(204)

    const ok = fakeSender()
    expect(await sendDueReminders(before(23 * HOUR), ok.send)).toMatchObject({ reminders: 1, notifications: 2 })

    // The phones turned notifications off: the push service answers "gone"
    const gone = fakeSender('gone')
    expect(await sendDueReminders(before(1 * HOUR), gone.send)).toMatchObject({ reminders: 1, removedDevices: 2 })
    expect(await prisma.pushSubscription.count({ where: { userId: client.user.id } })).toBe(0)
  })

  it('duas chamadas ao mesmo tempo não mandam o mesmo lembrete duas vezes', async () => {
    const { before } = await setup()
    const fake = fakeSender()

    const [a, b] = await Promise.all([
      sendDueReminders(before(23 * HOUR), fake.send),
      sendDueReminders(before(23 * HOUR), fake.send),
    ])
    expect(a.reminders + b.reminders).toBe(1)
    expect(fake.sent).toHaveLength(1)
  })
})

describe('rota dos lembretes (GitHub Action)', () => {
  it('exige a senha CRON_SECRET', async () => {
    await api().post('/reminders/send').expect(401)
    await api().post('/reminders/send').set({ Authorization: 'Bearer senha-errada' }).expect(401)
    const res = await api().post('/reminders/send').set(CRON).expect(200)
    expect(res.body).toEqual({ reminders: 0, notifications: 0, removedDevices: 0 })
  })
})

describe('aparelhos (notificações)', () => {
  beforeEach(() => {
    deviceCounter += 100
  })

  it('devolve a chave pública', async () => {
    const res = await api().get('/push/public-key').expect(200)
    expect(res.body.publicKey).toMatch(/^B/)
  })

  it('salva, troca de conta e remove o aparelho', async () => {
    const ana = await createClient()
    const bia = await createClient()
    const device = newDevice()

    await api().put('/push/subscription').set(bearer(ana.token)).send(device).expect(204)
    await api().put('/push/subscription').set(bearer(ana.token)).send(device).expect(204) // twice: no duplicate
    expect(await prisma.pushSubscription.count({ where: { userId: ana.user.id } })).toBe(1)

    // Bia logs in on the same phone and turns notifications on
    await api().put('/push/subscription').set(bearer(bia.token)).send(device).expect(204)
    expect(await prisma.pushSubscription.count({ where: { userId: ana.user.id } })).toBe(0)
    expect(await prisma.pushSubscription.count({ where: { userId: bia.user.id } })).toBe(1)

    // Ana can't remove Bia's device
    await api().delete('/push/subscription').set(bearer(ana.token)).send({ endpoint: device.endpoint }).expect(204)
    expect(await prisma.pushSubscription.count({ where: { userId: bia.user.id } })).toBe(1)

    await api().delete('/push/subscription').set(bearer(bia.token)).send({ endpoint: device.endpoint }).expect(204)
    expect(await prisma.pushSubscription.count()).toBe(0)
  })

  it('só aceita endereços dos serviços de push de verdade', async () => {
    const { token } = await createClient()
    const keys = { p256dh: 'x', auth: 'y' }

    for (const endpoint of [
      'https://site-estranho.com/push',
      'http://fcm.googleapis.com/fcm/send/abc', // not https
      'https://fcm.googleapis.com.site-estranho.com/x',
      'não é um endereço',
    ]) {
      await api().put('/push/subscription').set(bearer(token)).send({ endpoint, keys }).expect(400)
    }
    for (const endpoint of [
      'https://web.push.apple.com/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
    ]) {
      await api().put('/push/subscription').set(bearer(token)).send({ endpoint, keys }).expect(204)
    }
  })

  it('recusa quem não está logado e quem é dono', async () => {
    const owner = await createOwner()
    await api().put('/push/subscription').send(newDevice()).expect(401)
    await api().put('/push/subscription').set(bearer(owner.token)).send(newDevice()).expect(403)
  })
})
