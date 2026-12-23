import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { api, bearer, book, createBusinessWithTeam, createClient, createOwner } from './helpers.js'

// "Agora": segunda-feira, 07/12/2026, 10:00 em São Paulo.
const NOW = new Date('2026-12-07T13:00:00Z')
// Terça, 13:00: o agendamento de terça às 10:00 já passou
const AFTER_BOOKING = new Date('2026-12-08T16:00:00Z')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

type Business = Awaited<ReturnType<typeof createBusinessWithTeam>>

/** A client books the Corte with Zé on Tuesday at 10:00; returns the booking. */
async function bookedCorte(biz: Business) {
  const client = await createClient()
  const res = await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: '2026-12-08', time: '10:00' })
    .expect(201)
  return { client, appointmentId: res.body.appointment.id as string }
}

const ownerServices = async (biz: Business) =>
  (await api().get('/owner/services').set(biz.auth).expect(200)).body.services as { id: string; name: string }[]
const ownerProfessionals = async (biz: Business) =>
  (await api().get('/owner/professionals').set(biz.auth).expect(200)).body.professionals as { id: string }[]
const ownerPlans = async (biz: Business) =>
  (await api().get('/owner/plans').set(biz.auth).expect(200)).body.plans as { id: string }[]

async function createPlan(biz: Business, name = 'Plano Corte') {
  const res = await api()
    .post('/owner/plans')
    .set(biz.auth)
    .send({ name, priceCents: 7990, items: [{ serviceId: biz.corte, quantityPerMonth: 4 }] })
    .expect(201)
  return res.body.plan.id as string
}

async function subscribe(biz: Business, planId: string, status: 'ACTIVE' | 'CANCELED') {
  const client = await createClient()
  const establishment = await prisma.establishment.findUniqueOrThrow({ where: { slug: biz.slug } })
  await prisma.subscription.create({
    data: {
      planId,
      clientId: client.user.id,
      establishmentId: establishment.id,
      status,
      stripeSubscriptionId: `sub_${Math.random().toString(36).slice(2)}`,
      priceCents: 9990,
      currentPeriodStart: new Date('2026-12-01T03:00:00Z'),
      currentPeriodEnd: new Date('2027-01-01T03:00:00Z'),
    },
  })
}

describe('excluir serviço', () => {
  it('sem agendamento: apaga de verdade do banco', async () => {
    const biz = await createBusinessWithTeam()
    await api().delete(`/owner/services/${biz.corte}`).set(biz.auth).expect(204)

    expect(await prisma.service.findUnique({ where: { id: biz.corte } })).toBeNull()
    const pro = await api().get(`/owner/professionals/${biz.ze}`).set(biz.auth).expect(200)
    expect(pro.body.professional.services).toEqual([])
  })

  it('com agendamento: some de todas as listas, mas o histórico continua com nome e valor', async () => {
    const biz = await createBusinessWithTeam()
    const { client, appointmentId } = await bookedCorte(biz)
    vi.setSystemTime(AFTER_BOOKING)

    // Primeiro desativa (vai para "Desativados"), depois exclui
    await api().patch(`/owner/services/${biz.corte}`).set(biz.auth).send({ active: false }).expect(200)
    expect((await ownerServices(biz)).map((s) => s.id)).toContain(biz.corte)
    await api().delete(`/owner/services/${biz.corte}`).set(biz.auth).expect(204)

    // Marcado como excluído (não apagado) e fora da lista do dono, inclusive dos "Desativados"
    const row = await prisma.service.findUniqueOrThrow({ where: { id: biz.corte } })
    expect(row.deletedAt).not.toBeNull()
    expect(row.active).toBe(false)
    expect(await ownerServices(biz)).toEqual([])
    await api().get(`/owner/services/${biz.corte}`).set(biz.auth).expect(404)
    // Não volta: nem reativar, nem editar
    await api().patch(`/owner/services/${biz.corte}`).set(biz.auth).send({ active: true }).expect(404)
    const pro = await api().get(`/owner/professionals/${biz.ze}`).set(biz.auth).expect(200)
    expect(pro.body.professional.services).toEqual([])
    // Nem dá para colocar num profissional ou num plano
    await api().patch(`/owner/professionals/${biz.ze}`).set(biz.auth).send({ serviceIds: [biz.corte] }).expect(400)
    await api()
      .post('/owner/plans')
      .set(biz.auth)
      .send({ name: 'Plano Novo', priceCents: 5000, items: [{ serviceId: biz.corte, quantityPerMonth: 2 }] })
      .expect(400)

    // Histórico do cliente: nome e valor do dia
    const mine = await api().get('/appointments').set(bearer(client.token)).expect(200)
    const past = mine.body.past.find((a: { id: string }) => a.id === appointmentId)
    expect(past.services).toEqual([expect.objectContaining({ name: 'Corte', priceCents: 4500 })])
    // Agenda do dono daquele dia
    const agenda = await api().get('/owner/appointments').query({ date: '2026-12-08' }).set(biz.auth).expect(200)
    expect(agenda.body.appointments[0].services[0]).toMatchObject({ name: 'Corte', priceCents: 4500 })
    // Resumo
    const report = await api()
      .get('/owner/reports')
      .query({ period: 'custom', from: '2026-12-07', to: '2026-12-08' })
      .set(biz.auth)
      .expect(200)
    expect(report.body.services).toEqual([expect.objectContaining({ name: 'Corte', count: 1 })])
    expect(report.body.totals.servicesCents).toBe(4500)
  })

  it('excluído não aparece na página pública nem no agendamento', async () => {
    const biz = await createBusinessWithTeam()
    await bookedCorte(biz)
    await api().delete(`/owner/services/${biz.corte}`).set(biz.auth).expect(204)

    const page = await api().get(`/public/establishments/${biz.slug}`).expect(200)
    expect(page.body.services).toEqual([])
    await api()
      .get(`/public/establishments/${biz.slug}/availability`)
      .query({ serviceId: biz.corte, date: '2026-12-09' })
      .expect(404)
    const client = await createClient()
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ana, date: '2026-12-09', time: '10:00' }).expect(
      404,
    )
    // Nem pelo agendamento do dono
    await api()
      .post('/owner/appointments')
      .set(biz.auth)
      .send({
        client: { type: 'no-login', name: 'João', phone: '41998765432' },
        serviceIds: [biz.corte],
        professionalId: biz.ana,
        date: '2026-12-09',
        time: '10:00',
      })
      .expect(404)
  })

  it('não exclui serviço de um plano ativo (nem de plano desativado que ainda tem assinante)', async () => {
    const biz = await createBusinessWithTeam()
    const planId = await createPlan(biz, 'Plano Corte')

    const refused = await api().delete(`/owner/services/${biz.corte}`).set(biz.auth).expect(409)
    expect(refused.body.message).toBe('Este serviço faz parte do Plano Corte. Remova-o do plano antes de excluir.')

    // Desativado, mas com assinante em dia: continua recusando
    await subscribe(biz, planId, 'ACTIVE')
    await api().patch(`/owner/plans/${planId}`).set(biz.auth).send({ active: false }).expect(200)
    await api().delete(`/owner/services/${biz.corte}`).set(biz.auth).expect(409)
    expect(await prisma.service.findUnique({ where: { id: biz.corte } })).not.toBeNull()
  })

  it('plano desativado sem assinante: exclui, e o plano não pode ser reativado com ele', async () => {
    const biz = await createBusinessWithTeam()
    const planId = await createPlan(biz, 'Ouro')
    await api().patch(`/owner/plans/${planId}`).set(biz.auth).send({ active: false }).expect(200)

    await api().delete(`/owner/services/${biz.corte}`).set(biz.auth).expect(204)
    // Fica no plano antigo (histórico), marcado como excluído
    expect((await prisma.service.findUniqueOrThrow({ where: { id: biz.corte } })).deletedAt).not.toBeNull()
    const plan = await api().get(`/owner/plans/${planId}`).set(biz.auth).expect(200)
    expect(plan.body.plan.items).toEqual([expect.objectContaining({ serviceName: 'Corte', serviceDeleted: true })])

    const reactivate = await api().patch(`/owner/plans/${planId}`).set(biz.auth).send({ active: true }).expect(409)
    expect(reactivate.body.message).toBe('O serviço Corte foi excluído. Tire-o do plano antes de reativar.')
  })
})

describe('excluir profissional', () => {
  it('sem agendamento: apaga de verdade', async () => {
    const biz = await createBusinessWithTeam()
    await api().delete(`/owner/professionals/${biz.ana}`).set(biz.auth).expect(204)
    expect(await prisma.professional.findUnique({ where: { id: biz.ana } })).toBeNull()
  })

  it('com agendamento marcado à frente: recusa', async () => {
    const biz = await createBusinessWithTeam()
    await bookedCorte(biz)
    const res = await api().delete(`/owner/professionals/${biz.ze}`).set(biz.auth).expect(409)
    expect(res.body.message).toBe('Este profissional tem agendamentos marcados. Cancele-os antes de excluir.')
  })

  it('só com agendamentos antigos: some das listas, e o histórico continua com o nome', async () => {
    const biz = await createBusinessWithTeam()
    const { client, appointmentId } = await bookedCorte(biz)
    vi.setSystemTime(AFTER_BOOKING)

    await api().delete(`/owner/professionals/${biz.ze}`).set(biz.auth).expect(204)

    const row = await prisma.professional.findUniqueOrThrow({ where: { id: biz.ze } })
    expect(row).toMatchObject({ active: false })
    expect(row.deletedAt).not.toBeNull()
    expect((await ownerProfessionals(biz)).map((p) => p.id)).toEqual([biz.ana])
    await api().patch(`/owner/professionals/${biz.ze}`).set(biz.auth).send({ active: true }).expect(404)
    const service = await api().get(`/owner/services/${biz.corte}`).set(biz.auth).expect(200)
    expect(service.body.service.professionalIds).toEqual([biz.ana])

    // Fora da página pública
    const page = await api().get(`/public/establishments/${biz.slug}`).expect(200)
    expect(page.body.professionals.map((p: { id: string }) => p.id)).toEqual([biz.ana])

    // Histórico: o nome continua
    const mine = await api().get('/appointments').set(bearer(client.token)).expect(200)
    const past = mine.body.past.find((a: { id: string }) => a.id === appointmentId)
    expect(past.professional.name).toBe('Zé')
    const agenda = await api().get('/owner/appointments').query({ date: '2026-12-08' }).set(biz.auth).expect(200)
    expect(agenda.body.appointments[0].professional.name).toBe('Zé')
  })
})

describe('excluir plano', () => {
  it('sem nunca ter tido assinante: apaga de verdade', async () => {
    const biz = await createBusinessWithTeam()
    const planId = await createPlan(biz)
    await api().delete(`/owner/plans/${planId}`).set(biz.auth).expect(204)
    expect(await prisma.plan.findUnique({ where: { id: planId } })).toBeNull()
  })

  it('com assinante em dia: recusa', async () => {
    const biz = await createBusinessWithTeam()
    const planId = await createPlan(biz)
    await subscribe(biz, planId, 'ACTIVE')
    const res = await api().delete(`/owner/plans/${planId}`).set(biz.auth).expect(409)
    expect(res.body.message).toMatch(/ainda tem assinantes/)
  })

  it('só com assinaturas encerradas: some das listas, mas continua no histórico', async () => {
    const biz = await createBusinessWithTeam()
    const planId = await createPlan(biz)
    await subscribe(biz, planId, 'CANCELED')

    await api().delete(`/owner/plans/${planId}`).set(biz.auth).expect(204)
    const row = await prisma.plan.findUniqueOrThrow({ where: { id: planId } })
    expect(row.deletedAt).not.toBeNull()
    expect(row.active).toBe(false)
    expect(await ownerPlans(biz)).toEqual([])
    await api().get(`/owner/plans/${planId}`).set(biz.auth).expect(404)
    const page = await api().get(`/public/establishments/${biz.slug}`).expect(200)
    expect(page.body.plans).toEqual([])
  })
})

describe('segurança', () => {
  it('um dono não exclui serviço, profissional nem plano de outro', async () => {
    const biz = await createBusinessWithTeam()
    const planId = await createPlan(biz)
    const other = await createOwner('Outra Barbearia')

    await api().delete(`/owner/services/${biz.corte}`).set(bearer(other.token)).expect(404)
    await api().delete(`/owner/professionals/${biz.ze}`).set(bearer(other.token)).expect(404)
    await api().delete(`/owner/plans/${planId}`).set(bearer(other.token)).expect(404)
  })
})
