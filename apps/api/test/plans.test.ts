import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addMonths, periodOf, weekOf } from '../src/lib/plans.js'
import { prisma } from '../src/lib/prisma.js'
import { setStripeApi } from '../src/lib/stripe.js'
import { api, bearer, book, createBusinessWithTeam, createClient } from './helpers.js'
import { connectPlanEstablishment, createStripeFake, sendStripeEvent, stripeSubscription } from './stripe-fake.js'

// "Agora": segunda-feira, 07/12/2026, 10:00 em São Paulo.
// Período pago das assinaturas dos testes: 01/12 a 15/12 (o seguinte vai até 15/01).
const PERIOD_START = new Date('2026-12-01T03:00:00Z')
const PERIOD_END = new Date('2026-12-15T03:00:00Z')

let stripe: ReturnType<typeof createStripeFake>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T13:00:00Z'))
  stripe = createStripeFake()
  setStripeApi(stripe.api)
})
afterEach(() => {
  vi.useRealTimers()
  setStripeApi()
})

type Business = Awaited<ReturnType<typeof createBusinessWithTeam>>
type Item = { serviceId: string; quantityPerMonth: number | null; maxPerWeek?: number | null }

async function createPlan(biz: Business, items: Item[], extra: object = {}) {
  const res = await api()
    .post('/owner/plans')
    .set(biz.auth)
    .send({ name: 'Plano Corte', priceCents: 9990, items, ...extra })
    .expect(201)
  const id = res.body.plan.id as string
  // Recebe pelo Stripe Connect: sem conta ativa, ninguém assina (ver connect.test.ts)
  await connectPlanEstablishment(id)
  return id
}

let subCounter = 0

/**
 * The client goes through Checkout and Stripe confirms the payment (webhook).
 * Returns the Stripe id of the subscription.
 */
async function subscribe(
  client: { token: string; user: { id: string } },
  planId: string,
  options: { cancelAtPeriodEnd?: boolean } = {},
) {
  const res = await api().post('/subscriptions/checkout').set(bearer(client.token)).send({ planId }).expect(200)
  expect(res.body.url).toContain('checkout.stripe.com')

  const checkout = stripe.checkouts.at(-1)!
  const id = `sub_test_${++subCounter}`
  stripe.subscriptions.set(
    id,
    stripeSubscription({
      id,
      start: PERIOD_START,
      end: PERIOD_END,
      metadata: checkout.subscription_data!.metadata as Record<string, string>,
      cancelAtPeriodEnd: options.cancelAtPeriodEnd,
    }),
  )
  await sendStripeEvent('checkout.session.completed', { subscription: id }).expect(200)
  return id
}

/** Books Corte with Zé (or Ana) and says whether the plan covered it. */
async function bookCorte(biz: Business, token: string, date: string, time = '10:00', professional: 'ze' | 'ana' = 'ze') {
  const res = await book(token, { serviceId: biz.corte, professionalId: biz[professional], date, time }).expect(201)
  return { id: res.body.appointment.id as string, covered: res.body.appointment.services[0].planName !== null }
}

const coverage = async (biz: Business, token: string, date: string, time = '10:00') =>
  (await api().get('/appointments/coverage').query({ serviceIds: biz.corte, date, time }).set(bearer(token)).expect(200))
    .body.coverage

describe('planos: dono', () => {
  it('cria, edita, desativa e mostra os planos ativos na página', async () => {
    const biz = await createBusinessWithTeam()
    const id = await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }], { description: 'Corte toda semana' })

    const edited = await api()
      .patch(`/owner/plans/${id}`)
      .set(biz.auth)
      .send({ name: 'Corte ilimitado', priceCents: 12990, items: [{ serviceId: biz.corte, quantityPerMonth: null, maxPerWeek: 1 }] })
      .expect(200)
    expect(edited.body.plan).toMatchObject({
      name: 'Corte ilimitado',
      priceCents: 12990,
      items: [{ serviceName: 'Corte', quantityPerMonth: null, maxPerWeek: 1 }],
      locked: false,
    })

    let page = await api().get(`/public/establishments/${biz.slug}`).expect(200)
    expect(page.body.plans).toHaveLength(1)
    expect(page.body.paymentsEnabled).toBe(true)

    await api().patch(`/owner/plans/${id}`).set(biz.auth).send({ active: false }).expect(200)
    page = await api().get(`/public/establishments/${biz.slug}`).expect(200)
    expect(page.body.plans).toHaveLength(0)
    expect((await api().get('/owner/plans').set(biz.auth)).body.plans).toHaveLength(1) // o dono ainda vê
  })

  it('valida os dados do plano', async () => {
    const biz = await createBusinessWithTeam()
    const other = await createBusinessWithTeam('Salão da Ana')
    const send = (body: object) => api().post('/owner/plans').set(biz.auth).send({ name: 'Plano', priceCents: 5000, ...body })

    await send({ items: [] }).expect(400)
    await send({ items: [{ serviceId: biz.corte, quantityPerMonth: 0 }] }).expect(400)
    await send({ items: [{ serviceId: biz.corte, quantityPerMonth: 2 }, { serviceId: biz.corte, quantityPerMonth: 1 }] }).expect(400)
    await send({ priceCents: 50, items: [{ serviceId: biz.corte, quantityPerMonth: 2 }] }).expect(400)
    // Serviço de outro estabelecimento
    await send({ items: [{ serviceId: other.corte, quantityPerMonth: 2 }] }).expect(400)

    // Quantidade por mês não tem limite por semana
    const ok = await send({ items: [{ serviceId: biz.corte, quantityPerMonth: 4, maxPerWeek: 1 }] }).expect(201)
    expect(ok.body.plan.items[0].maxPerWeek).toBeNull()
  })

  it('um dono não mexe nos planos de outro', async () => {
    const biz = await createBusinessWithTeam()
    const other = await createBusinessWithTeam('Salão da Ana')
    const id = await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }])

    await api().get(`/owner/plans/${id}`).set(other.auth).expect(404)
    await api().patch(`/owner/plans/${id}`).set(other.auth).send({ active: false }).expect(404)
    await api().get(`/owner/plans/${id}/subscribers`).set(other.auth).expect(404)
    expect((await api().get('/owner/plans').set(other.auth)).body.plans).toHaveLength(0)
    expect((await prisma.plan.findUniqueOrThrow({ where: { id } })).active).toBe(true)
  })

  it('com assinantes, os serviços não mudam; nome, descrição e preço sim', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const id = await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }])
    await subscribe(client, id)

    // O preço muda só para quem assinar depois: quem já assina continua pagando o antigo
    await api().patch(`/owner/plans/${id}`).set(biz.auth).send({ priceCents: 12990 }).expect(200)
    const current = await api().get('/subscriptions').set(bearer(client.token)).expect(200)
    expect(current.body.subscriptions[0].plan.priceCents).toBe(9990)
    await api()
      .patch(`/owner/plans/${id}`)
      .set(biz.auth)
      .send({ items: [{ serviceId: biz.corte, quantityPerMonth: 1 }] })
      .expect(409)
    const ok = await api().patch(`/owner/plans/${id}`).set(biz.auth).send({ name: 'Novo nome', active: false }).expect(200)
    expect(ok.body.plan).toMatchObject({ name: 'Novo nome', locked: true, subscriberCount: 1 })

    // Desativado: some da página, mas quem assina continua com o plano
    const mine = await api().get('/subscriptions').set(bearer(client.token)).expect(200)
    expect(mine.body.subscriptions).toHaveLength(1)
  })

  it('lista os assinantes com a situação, e a agenda marca os cobertos', async () => {
    const biz = await createBusinessWithTeam()
    const ana = await createClient()
    const bia = await createClient()
    const id = await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }])
    await subscribe(ana, id)
    const biaSub = await subscribe(bia, id)
    stripe.subscriptions.set(biaSub, { ...stripe.subscriptions.get(biaSub)!, status: 'past_due' })
    await sendStripeEvent('customer.subscription.updated', { id: biaSub }).expect(200)

    const list = await api().get(`/owner/plans/${id}/subscribers`).set(biz.auth).expect(200)
    expect(list.body.subscribers.map((s: { status: string }) => s.status)).toEqual(['ACTIVE', 'PAST_DUE'])

    await bookCorte(biz, ana.token, '2026-12-08')
    await book(bia.token, { serviceId: biz.corte, professionalId: biz.ana, date: '2026-12-08', time: '10:00' }).expect(201)
    const agenda = await api().get('/owner/appointments').query({ date: '2026-12-08' }).set(biz.auth).expect(200)
    const plans = agenda.body.appointments.map((a: { services: { planName: string | null }[] }) => a.services[0].planName)
    expect(plans.sort()).toEqual([null, 'Plano Corte'].sort())
  })

  it('serviço que faz parte de um plano não pode ser excluído', async () => {
    const biz = await createBusinessWithTeam()
    await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }])
    const res = await api().delete(`/owner/services/${biz.corte}`).set(biz.auth).expect(409)
    expect(res.body.message).toContain('plano')
  })
})

describe('planos: assinatura e pagamento (Stripe)', () => {
  it('assina pelo Checkout e só fica ativo quando o Stripe confirma', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const id = await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }])

    await api().post('/subscriptions/checkout').set(bearer(client.token)).send({ planId: id }).expect(200)
    const checkout = stripe.checkouts[0]
    expect(checkout).toMatchObject({
      mode: 'subscription',
      line_items: [{ price: stripe.prices[0].id, quantity: 1 }],
      subscription_data: { metadata: { planId: id, clientId: client.user.id } },
    })
    // Voltar da tela de pagamento não ativa nada: sem aviso do Stripe, sem plano
    expect((await api().get('/subscriptions').set(bearer(client.token))).body.subscriptions).toHaveLength(0)

    const subId = 'sub_confirmado'
    stripe.subscriptions.set(
      subId,
      stripeSubscription({ id: subId, start: PERIOD_START, end: PERIOD_END, metadata: { planId: id, clientId: client.user.id } }),
    )
    await sendStripeEvent('checkout.session.completed', { subscription: subId }).expect(200)
    // O mesmo aviso de novo (o Stripe às vezes repete) não duplica
    await sendStripeEvent('customer.subscription.created', { id: subId }).expect(200)

    const mine = await api().get('/subscriptions').set(bearer(client.token)).expect(200)
    expect(mine.body.subscriptions).toHaveLength(1)
    expect(mine.body.subscriptions[0]).toMatchObject({
      status: 'ACTIVE',
      currentPeriodEnd: PERIOD_END.toISOString(),
      plan: { name: 'Plano Corte', priceCents: 9990 },
      items: [{ serviceName: 'Corte', quantityPerMonth: 4, used: 0, remaining: 4 }],
    })
  })

  it('aviso sem assinatura válida do Stripe é recusado', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const id = await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }])
    stripe.subscriptions.set(
      'sub_falsa',
      stripeSubscription({ id: 'sub_falsa', start: PERIOD_START, end: PERIOD_END, metadata: { planId: id, clientId: client.user.id } }),
    )

    await sendStripeEvent('checkout.session.completed', { subscription: 'sub_falsa' }, 't=1,v1=assinatura-inventada').expect(400)
    await api().post('/stripe/webhook').set('Content-Type', 'application/json').send({ type: 'checkout.session.completed' }).expect(400)
    expect(await prisma.subscription.count()).toBe(0)
  })

  it('um plano por estabelecimento; plano desativado não pode ser assinado; dono não assina', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const a = await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }])
    const b = await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 8 }])
    await subscribe(client, a)

    await api().post('/subscriptions/checkout').set(bearer(client.token)).send({ planId: b }).expect(409)
    await api().patch(`/owner/plans/${b}`).set(biz.auth).send({ active: false }).expect(200)
    const other = await createClient()
    await api().post('/subscriptions/checkout').set(bearer(other.token)).send({ planId: b }).expect(404)
    await api().post('/subscriptions/checkout').set(biz.auth).send({ planId: a }).expect(403)
    // O cliente no Stripe é criado uma vez só
    await api().post('/subscriptions/checkout').set(bearer(other.token)).send({ planId: a }).expect(200)
    await api().post('/subscriptions/checkout').set(bearer(other.token)).send({ planId: a }).expect(200)
    expect(stripe.customers.filter((id) => id === other.user.id)).toHaveLength(1)
  })

  it('cancelar: continua valendo até o fim do mês pago, depois não cobre', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const other = await createClient()
    const id = await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }])
    const subId = await subscribe(client, id)
    const localId = (await api().get('/subscriptions').set(bearer(client.token))).body.subscriptions[0].id

    await api().post(`/subscriptions/${localId}/cancel`).set(bearer(other.token)).expect(404)
    await api().post(`/subscriptions/${localId}/cancel`).set(bearer(client.token)).expect(204)
    expect(stripe.subscriptions.get(subId)!.cancel_at_period_end).toBe(true)

    const mine = (await api().get('/subscriptions').set(bearer(client.token))).body.subscriptions[0]
    expect(mine).toMatchObject({ status: 'ACTIVE', cancelAtPeriodEnd: true })

    expect((await bookCorte(biz, client.token, '2026-12-08')).covered).toBe(true) // dentro do mês pago
    expect((await bookCorte(biz, client.token, '2026-12-16')).covered).toBe(false) // depois: preço normal

    // No fim do período o Stripe encerra
    stripe.subscriptions.set(subId, { ...stripe.subscriptions.get(subId)!, status: 'canceled' })
    await sendStripeEvent('customer.subscription.deleted', { id: subId }).expect(200)
    expect((await api().get('/subscriptions').set(bearer(client.token))).body.subscriptions).toHaveLength(0)
    expect((await bookCorte(biz, client.token, '2026-12-09')).covered).toBe(false)
  })
})

describe('planos: uso ao agendar', () => {
  it('quantidade por mês: usa o plano até acabar, depois preço normal', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    await subscribe(client, await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 2 }]))

    expect(await coverage(biz, client.token, '2026-12-08')).toEqual({ planName: 'Plano Corte' })
    expect((await bookCorte(biz, client.token, '2026-12-08')).covered).toBe(true)
    expect((await bookCorte(biz, client.token, '2026-12-09')).covered).toBe(true)
    expect(await coverage(biz, client.token, '2026-12-10')).toBeNull()
    expect((await bookCorte(biz, client.token, '2026-12-10')).covered).toBe(false)

    const mine = (await api().get('/subscriptions').set(bearer(client.token))).body.subscriptions[0]
    expect(mine.items[0]).toMatchObject({ used: 2, remaining: 0 })
  })

  it('não acumula: o período seguinte começa do zero (e respeita o limite dele)', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    await subscribe(client, await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 2 }]))

    // Neste período usa só 1 (sobra 1, que não passa para o próximo)
    expect((await bookCorte(biz, client.token, '2026-12-08')).covered).toBe(true)
    // Depois da próxima cobrança (15/12), a assinatura vai renovar: conta no período seguinte
    expect((await bookCorte(biz, client.token, '2026-12-16')).covered).toBe(true)
    expect((await bookCorte(biz, client.token, '2026-12-17')).covered).toBe(true)
    expect((await bookCorte(biz, client.token, '2026-12-18')).covered).toBe(false) // 3º do período seguinte
    expect((await bookCorte(biz, client.token, '2026-12-09')).covered).toBe(true) // o que sobrou deste período
  })

  it('cancelar o agendamento devolve o uso', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    await subscribe(client, await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 1 }]))

    const first = await bookCorte(biz, client.token, '2026-12-08')
    expect(first.covered).toBe(true)
    expect(await coverage(biz, client.token, '2026-12-09')).toBeNull()

    await api().post(`/appointments/${first.id}/cancel`).set(bearer(client.token)).expect(200)
    expect((await bookCorte(biz, client.token, '2026-12-09')).covered).toBe(true)
  })

  it('não compareceu conta como uso', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    await subscribe(client, await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 1 }]))

    const first = await bookCorte(biz, client.token, '2026-12-08')
    vi.setSystemTime(new Date('2026-12-08T14:00:00Z'))
    await api().patch(`/owner/appointments/${first.id}`).set(biz.auth).send({ status: 'NO_SHOW' }).expect(200)
    expect((await bookCorte(biz, client.token, '2026-12-10')).covered).toBe(false)
  })

  it('ilimitado com limite por semana (segunda a domingo)', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    await subscribe(client, await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: null, maxPerWeek: 1 }]))

    expect((await bookCorte(biz, client.token, '2026-12-08')).covered).toBe(true) // terça
    expect((await bookCorte(biz, client.token, '2026-12-12')).covered).toBe(false) // sábado, mesma semana
    expect((await bookCorte(biz, client.token, '2026-12-14')).covered).toBe(true) // segunda seguinte
    expect((await bookCorte(biz, client.token, '2026-12-21')).covered).toBe(true) // e a outra

    const mine = (await api().get('/subscriptions').set(bearer(client.token))).body.subscriptions[0]
    expect(mine.items[0]).toMatchObject({ quantityPerMonth: null, maxPerWeek: 1, remaining: null, usedThisWeek: 1 })
  })

  it('ilimitado sem limite: cobre sempre', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    await subscribe(client, await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: null }]))
    for (const time of ['09:00', '10:00', '11:00']) {
      expect((await bookCorte(biz, client.token, '2026-12-08', time)).covered).toBe(true)
    }
  })

  it('pagamento pendente não cobre; o que já estava marcado continua coberto', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const subId = await subscribe(client, await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }]))
    const before = await bookCorte(biz, client.token, '2026-12-16') // período seguinte, marcado antes

    stripe.subscriptions.set(subId, {
      ...stripe.subscriptions.get(subId)!,
      status: 'past_due',
      latest_invoice: { status: 'open', hosted_invoice_url: 'https://invoice.stripe.com/i/teste' },
    } as never)
    await sendStripeEvent('invoice.payment_failed', { parent: { subscription_details: { subscription: subId } } }).expect(200)

    const mine = (await api().get('/subscriptions').set(bearer(client.token))).body.subscriptions[0]
    expect(mine).toMatchObject({ status: 'PAST_DUE', pendingInvoiceUrl: 'https://invoice.stripe.com/i/teste' })
    expect(await coverage(biz, client.token, '2026-12-08')).toBeNull()
    expect((await bookCorte(biz, client.token, '2026-12-08')).covered).toBe(false)

    const kept = await prisma.appointmentService.findFirstOrThrow({ where: { appointmentId: before.id } })
    expect(kept.subscriptionId).not.toBeNull()

    // Pagou: volta a cobrir
    stripe.subscriptions.set(subId, { ...stripe.subscriptions.get(subId)!, status: 'active', latest_invoice: null })
    await sendStripeEvent('invoice.paid', { parent: { subscription_details: { subscription: subId } } }).expect(200)
    expect((await bookCorte(biz, client.token, '2026-12-09')).covered).toBe(true)
  })

  it('só cobre os serviços do plano e no estabelecimento do plano', async () => {
    const biz = await createBusinessWithTeam()
    const other = await createBusinessWithTeam('Salão da Ana')
    const client = await createClient()
    await subscribe(client, await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }]))

    const barba = (
      await api().post('/owner/services').set(biz.auth).send({ name: 'Barba', priceCents: 3000, durationMinutes: 30, professionalIds: [biz.ze] }).expect(201)
    ).body.service.id
    const res = await book(client.token, { serviceId: barba, professionalId: biz.ze, date: '2026-12-08', time: '15:00' }).expect(201)
    expect(res.body.appointment.services[0].planName).toBeNull()
    expect((await bookCorte(other, client.token, '2026-12-08')).covered).toBe(false)
  })

  it('dois agendamentos ao mesmo tempo não passam do limite', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    await subscribe(client, await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 1 }]))

    const results = await Promise.all([
      bookCorte(biz, client.token, '2026-12-08', '10:00', 'ze'),
      bookCorte(biz, client.token, '2026-12-08', '10:00', 'ana'),
    ])
    expect(results.filter((r) => r.covered)).toHaveLength(1)
  })
})

describe('planos: vários serviços no mesmo agendamento', () => {
  /** Barba (R$ 30), feita pelo Zé, além do Corte (R$ 45). */
  async function withBarba(biz: Business) {
    return (
      await api()
        .post('/owner/services')
        .set(biz.auth)
        .send({ name: 'Barba', priceCents: 3000, durationMinutes: 30, professionalIds: [biz.ze] })
        .expect(201)
    ).body.service.id as string
  }
  const bookBoth = (biz: Business, barba: string, token: string, date: string, time = '10:00') =>
    api().post('/appointments').set(bearer(token)).send({ serviceIds: [biz.corte, barba], professionalId: biz.ze, date, time })

  it('o plano cobre só parte: o resto é pago no local', async () => {
    const biz = await createBusinessWithTeam()
    const barba = await withBarba(biz)
    const client = await createClient()
    await subscribe(client, await createPlan(biz, [{ serviceId: biz.corte, quantityPerMonth: 4 }]))

    // Antes de confirmar: serviço por serviço
    const preview = await api()
      .get('/appointments/coverage')
      .query({ serviceIds: `${barba},${biz.corte}`, date: '2026-12-08', time: '10:00' })
      .set(bearer(client.token))
      .expect(200)
    expect(preview.body.services).toEqual([
      { serviceId: barba, planName: null, limitReached: null },
      { serviceId: biz.corte, planName: 'Plano Corte', limitReached: null },
    ])

    const res = await bookBoth(biz, barba, client.token, '2026-12-08').expect(201)
    expect(res.body.appointment).toMatchObject({
      priceCents: 7500,
      payAtPlaceCents: 3000, // só a barba
      services: [
        { name: 'Barba', planName: null },
        { name: 'Corte', planName: 'Plano Corte' },
      ],
    })
  })

  it('cada serviço gasta um uso do seu item; sem uso, preço normal', async () => {
    const biz = await createBusinessWithTeam()
    const barba = await withBarba(biz)
    const client = await createClient()
    await subscribe(
      client,
      await createPlan(biz, [
        { serviceId: biz.corte, quantityPerMonth: 1 },
        { serviceId: barba, quantityPerMonth: 2 },
      ]),
    )

    const first = (await bookBoth(biz, barba, client.token, '2026-12-08').expect(201)).body.appointment
    expect(first.payAtPlaceCents).toBe(0) // os dois cobertos
    // O corte acabou; a barba ainda tem um uso
    const second = (await bookBoth(biz, barba, client.token, '2026-12-09').expect(201)).body.appointment
    expect(second.services.map((s: { planName: string | null }) => s.planName)).toEqual(['Plano Corte', null])
    expect(second.payAtPlaceCents).toBe(4500)

    const usage = (await api().get('/subscriptions').set(bearer(client.token))).body.subscriptions[0].items
    expect(usage.map((i: { serviceName: string; used: number }) => [i.serviceName, i.used])).toEqual([
      ['Barba', 2],
      ['Corte', 1],
    ])
  })

  it('limite atingido: a consulta diz se foi o do mês ou o da semana', async () => {
    const biz = await createBusinessWithTeam()
    const barba = await withBarba(biz)
    const client = await createClient()
    await subscribe(
      client,
      await createPlan(biz, [
        { serviceId: biz.corte, quantityPerMonth: 1 },
        { serviceId: barba, quantityPerMonth: null, maxPerWeek: 1 },
      ]),
    )
    const check = async (date: string) =>
      (
        await api()
          .get('/appointments/coverage')
          .query({ serviceIds: `${barba},${biz.corte}`, date, time: '15:00' })
          .set(bearer(client.token))
          .expect(200)
      ).body.services.map((s: { planName: string | null; limitReached: string | null }) => [s.planName, s.limitReached])

    await bookBoth(biz, barba, client.token, '2026-12-08').expect(201) // usa o corte do mês e a barba da semana
    expect(await check('2026-12-09')).toEqual([
      [null, 'week'], // barba: já usou a desta semana
      [null, 'month'], // corte: já usou o do mês
    ])
    // Semana seguinte, ainda no mesmo período: a barba volta; o corte, não
    expect(await check('2026-12-14')).toEqual([
      ['Plano Corte', null],
      [null, 'month'],
    ])
    // Depois da próxima cobrança (15/12), o período seguinte começa do zero
    expect(await check('2026-12-16')).toEqual([
      ['Plano Corte', null],
      ['Plano Corte', null],
    ])
  })

  it('cancelar devolve todos os usos do agendamento', async () => {
    const biz = await createBusinessWithTeam()
    const barba = await withBarba(biz)
    const client = await createClient()
    await subscribe(
      client,
      await createPlan(biz, [
        { serviceId: biz.corte, quantityPerMonth: 1 },
        { serviceId: barba, quantityPerMonth: 1 },
      ]),
    )

    const first = (await bookBoth(biz, barba, client.token, '2026-12-08').expect(201)).body.appointment
    expect(first.payAtPlaceCents).toBe(0)
    await api().post(`/appointments/${first.id}/cancel`).set(bearer(client.token)).expect(200)

    const usage = (await api().get('/subscriptions').set(bearer(client.token))).body.subscriptions[0].items
    expect(usage.every((i: { used: number }) => i.used === 0)).toBe(true)
    const again = (await bookBoth(biz, barba, client.token, '2026-12-09').expect(201)).body.appointment
    expect(again.payAtPlaceCents).toBe(0) // os dois usos voltaram
  })
})

describe('períodos', () => {
  it('mês seguinte no mesmo dia (31/01 vira 28/02)', () => {
    expect(addMonths(new Date('2027-01-31T12:00:00Z'), 1).toISOString()).toBe('2027-02-28T12:00:00.000Z')
    expect(addMonths(new Date('2027-01-31T12:00:00Z'), 2, 31).toISOString()).toBe('2027-03-31T12:00:00.000Z')
  })

  it('agendamento depois da cobrança: período seguinte só se for renovar', () => {
    const sub = { currentPeriodStart: PERIOD_START, currentPeriodEnd: PERIOD_END, cancelAtPeriodEnd: false }
    expect(periodOf(sub, new Date('2026-12-10T12:00:00Z'))).toEqual({ start: PERIOD_START, end: PERIOD_END })
    expect(periodOf(sub, new Date('2026-12-20T12:00:00Z'))).toEqual({ start: PERIOD_END, end: new Date('2027-01-15T03:00:00Z') })
    expect(periodOf({ ...sub, cancelAtPeriodEnd: true }, new Date('2026-12-20T12:00:00Z'))).toBeNull()
  })

  it('semana de segunda a domingo no fuso do estabelecimento', () => {
    // Domingo 13/12 às 23:30 em São Paulo (já segunda em UTC) ainda é a semana de 07/12
    const week = weekOf(new Date('2026-12-14T02:30:00Z'), 'America/Sao_Paulo')
    expect(week).toEqual({ start: new Date('2026-12-07T03:00:00Z'), end: new Date('2026-12-14T03:00:00Z') })
  })
})
