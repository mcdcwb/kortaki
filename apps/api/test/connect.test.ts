import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEMO_OWNER_EMAIL, DEMO_PASSWORD, DEMO_SLUG } from '../src/demo/demo-accounts.js'
import { seedDemo } from '../src/demo/seed-demo.js'
import { env } from '../src/env.js'
import { prisma } from '../src/lib/prisma.js'
import { setStripeApi } from '../src/lib/stripe.js'
import { DEMO_CONNECT_MESSAGE } from '../src/routes/owner/payments-account.js'
import { SUBSCRIPTION_UNAVAILABLE } from '../src/routes/subscriptions.js'
import { api, bearer, createBusinessWithTeam, createClient } from './helpers.js'
import {
  connectPlanEstablishment,
  createStripeFake,
  sendConnectEvent,
  sendStripeEvent,
  stripeAccount,
  stripeSubscription,
} from './stripe-fake.js'

// Stripe Connect: cada estabelecimento recebe os planos na própria conta (cobrança de destino).

let stripe: ReturnType<typeof createStripeFake>

beforeEach(() => {
  stripe = createStripeFake()
  setStripeApi(stripe.api)
})
afterEach(() => {
  setStripeApi()
  env.KORTAKI_FEE_PERCENT = 0
})

type Business = Awaited<ReturnType<typeof createBusinessWithTeam>>

async function createPlan(biz: Business, priceCents = 9990) {
  const res = await api()
    .post('/owner/plans')
    .set(biz.auth)
    .send({ name: 'Plano Corte', priceCents, items: [{ serviceId: biz.corte, quantityPerMonth: 4 }] })
    .expect(201)
  return res.body.plan.id as string
}

const accountOf = (biz: Business) => api().get('/owner/payments-account').set(biz.auth).expect(200)
const checkout = (token: string, planId: string) => api().post('/subscriptions/checkout').set(bearer(token)).send({ planId })

describe('Connect: conta do estabelecimento', () => {
  it('cadastro no Stripe: cria a conta uma vez, continua o cadastro e o webhook ativa', async () => {
    const biz = await createBusinessWithTeam()
    expect((await accountOf(biz)).body).toEqual({ state: 'NOT_CONNECTED', demo: false, available: true })

    const first = await api().post('/owner/payments-account/onboarding-link').set(biz.auth).expect(200)
    expect(first.body.url).toContain('connect.stripe.com')
    expect(stripe.accountParams).toHaveLength(1)
    expect(stripe.accountParams[0]).toMatchObject({
      country: 'BR',
      controller: { stripe_dashboard: { type: 'express' }, fees: { payer: 'application' } },
      capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
    })
    // CPF/CNPJ nunca vão para o Stripe pelo app: o dono informa no cadastro de lá
    expect(JSON.stringify(stripe.accountParams[0])).not.toMatch(/tax_id|individual|company/)
    const accountId = 'acct_test_1'
    expect(stripe.accountLinks[0]).toMatchObject({
      account: accountId,
      type: 'account_onboarding',
      return_url: expect.stringContaining('/painel/ajustes?stripe=voltou'),
      refresh_url: expect.stringContaining('/painel/ajustes?stripe=expirou'),
    })

    // Cadastro incompleto: continua na mesma conta
    expect((await accountOf(biz)).body.state).toBe('PENDING')
    await api().post('/owner/payments-account/onboarding-link').set(biz.auth).expect(200)
    expect(stripe.accountParams).toHaveLength(1)
    expect(stripe.accountLinks).toHaveLength(2)
    await api().post('/owner/payments-account/dashboard-link').set(biz.auth).expect(409)

    // O Stripe avisa que a conta ficou pronta (sem o dono voltar ao app)
    stripe.accounts.set(accountId, stripeAccount(accountId, 'active'))
    await sendConnectEvent('account.updated', accountId, { id: accountId, object: 'account' }).expect(200)
    const saved = await prisma.establishment.findFirstOrThrow({ where: { stripeAccountId: accountId } })
    expect(saved.stripeAccountStatus).toBe('ACTIVE')
    expect((await accountOf(biz)).body.state).toBe('ACTIVE')

    const dashboard = await api().post('/owner/payments-account/dashboard-link').set(biz.auth).expect(200)
    expect(dashboard.body.url).toContain(accountId)
    await api().post('/owner/payments-account/onboarding-link').set(biz.auth).expect(409)

    // Restringida depois (falta documento): volta para pendente
    stripe.accounts.set(accountId, stripeAccount(accountId, 'restricted'))
    await sendConnectEvent('account.updated', accountId, { id: accountId, object: 'account' }).expect(200)
    expect((await accountOf(biz)).body.state).toBe('PENDING')

    // Saiu da plataforma: "Não conectado"
    await sendConnectEvent('account.application.deauthorized', accountId, { id: 'ca_1', object: 'application' }).expect(200)
    expect((await accountOf(biz)).body.state).toBe('NOT_CONNECTED')
  })

  it('aviso do Connect sem assinatura válida é recusado; conta desconhecida é ignorada', async () => {
    const biz = await createBusinessWithTeam()
    await api().post('/owner/payments-account/onboarding-link').set(biz.auth).expect(200)
    stripe.accounts.set('acct_test_1', stripeAccount('acct_test_1', 'active'))

    await sendConnectEvent('account.updated', 'acct_test_1', { id: 'acct_test_1', object: 'account' }, 't=1,v1=inventada').expect(400)
    // Sem assinatura nenhuma: recusado
    await api().post('/stripe/connect-webhook').set('Content-Type', 'application/json').send({ type: 'account.updated' }).expect(400)
    expect((await prisma.establishment.findFirstOrThrow({ where: { stripeAccountId: 'acct_test_1' } })).stripeAccountStatus).toBe('PENDING')

    await sendConnectEvent('account.updated', 'acct_de_outra_plataforma', { id: 'acct_de_outra_plataforma', object: 'account' }).expect(200)
  })

  it('o aviso do Connect assinado com o segredo do webhook normal é recusado', async () => {
    const payload = JSON.stringify({ id: 'evt_x', object: 'event', type: 'account.updated', account: 'acct_x', data: { object: {} } })
    const { testSignature } = await import('../src/lib/stripe.js')
    await api()
      .post('/stripe/connect-webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', testSignature(payload, false))
      .send(payload)
      .expect(400)
  })
})

describe('Connect: assinar planos', () => {
  it('sem conta ativa, o plano aparece mas não pode ser assinado', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const planId = await createPlan(biz)

    let page = (await api().get(`/public/establishments/${biz.slug}`).expect(200)).body
    expect(page.plans[0].canSubscribe).toBe(false)
    expect(page.paymentsEnabled).toBe(false) // apps instalados antes da mudança
    expect((await api().get('/owner/plans').set(biz.auth)).body.canSell).toBe(false)
    const refused = await checkout(client.token, planId).expect(409)
    expect(refused.body.message).toBe(SUBSCRIPTION_UNAVAILABLE)

    // Cadastro pendente também não vende
    await api().post('/owner/payments-account/onboarding-link').set(biz.auth).expect(200)
    await checkout(client.token, planId).expect(409)
    expect(stripe.checkouts).toHaveLength(0)
    expect(stripe.products).toHaveLength(0)

    stripe.accounts.set('acct_test_1', stripeAccount('acct_test_1', 'active'))
    await sendConnectEvent('account.updated', 'acct_test_1', { id: 'acct_test_1', object: 'account' }).expect(200)
    page = (await api().get(`/public/establishments/${biz.slug}`).expect(200)).body
    expect(page.plans[0].canSubscribe).toBe(true)
    expect((await api().get('/owner/plans').set(biz.auth)).body.canSell).toBe(true)
    await checkout(client.token, planId).expect(200)
    // A conta conectada nunca aparece na página pública
    expect(JSON.stringify(page)).not.toContain('acct_')
  })

  it('o dinheiro vai para a conta do estabelecimento, sem taxa com 0%', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const planId = await createPlan(biz)
    const account = await connectPlanEstablishment(planId)

    await checkout(client.token, planId).expect(200)
    const data = stripe.checkouts[0].subscription_data!
    expect(data.on_behalf_of).toBe(account)
    expect(data.transfer_data).toEqual({ destination: account })
    expect(data).not.toHaveProperty('application_fee_percent')
  })

  it('a taxa do Kortakí (KORTAKI_FEE_PERCENT) vai em cada assinatura nova', async () => {
    env.KORTAKI_FEE_PERCENT = 7.5
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    const planId = await createPlan(biz)
    const account = await connectPlanEstablishment(planId)

    await checkout(client.token, planId).expect(200)
    expect(stripe.checkouts[0].subscription_data).toMatchObject({
      application_fee_percent: 7.5,
      on_behalf_of: account,
      transfer_data: { destination: account },
    })
  })

  it('produto e preço do plano são criados uma vez e reaproveitados', async () => {
    const biz = await createBusinessWithTeam()
    const planId = await createPlan(biz)
    await connectPlanEstablishment(planId)

    for (let i = 0; i < 3; i++) await checkout((await createClient()).token, planId).expect(200)
    expect(stripe.products).toHaveLength(1)
    expect(stripe.products[0].params).toMatchObject({ name: 'Plano Corte · Barbearia do Zé', metadata: { planId } })
    expect(stripe.prices).toHaveLength(1)
    expect(stripe.prices[0].params).toMatchObject({
      product: stripe.products[0].id,
      currency: 'brl',
      unit_amount: 9990,
      recurring: { interval: 'month' },
    })
    expect(stripe.checkouts.map((c) => c.line_items)).toEqual(
      Array(3).fill([{ price: stripe.prices[0].id, quantity: 1 }]),
    )

    // Dois checkouts ao mesmo tempo num plano novo: ainda um produto e um preço
    const other = await createPlan(biz, 5000)
    const [a, b] = await Promise.all([createClient(), createClient()])
    await Promise.all([checkout(a.token, other).expect(200), checkout(b.token, other).expect(200)])
    expect(stripe.products).toHaveLength(2)
    expect(stripe.prices).toHaveLength(2)
  })

  it('trocar o valor cria um preço novo e arquiva o antigo; quem já assina continua no antigo', async () => {
    const biz = await createBusinessWithTeam()
    const first = await createClient()
    const planId = await createPlan(biz)
    await connectPlanEstablishment(planId)

    await checkout(first.token, planId).expect(200)
    stripe.subscriptions.set(
      'sub_antiga',
      stripeSubscription({
        id: 'sub_antiga',
        start: new Date('2026-12-01T03:00:00Z'),
        end: new Date('2027-01-01T03:00:00Z'),
        metadata: { planId, clientId: first.user.id },
        priceCents: 9990,
      }),
    )
    await sendStripeEvent('checkout.session.completed', { subscription: 'sub_antiga' }).expect(200)

    // Com assinante, o valor pode mudar (os serviços não)
    await api().patch(`/owner/plans/${planId}`).set(biz.auth).send({ priceCents: 12990, name: 'Plano Corte Plus' }).expect(200)
    expect(stripe.productUpdates).toEqual([
      { id: stripe.products[0].id, params: { name: 'Plano Corte Plus · Barbearia do Zé', description: '' } },
    ])
    expect(stripe.prices).toHaveLength(1) // o preço novo só nasce no próximo checkout

    const second = await createClient()
    await checkout(second.token, planId).expect(200)
    expect(stripe.products).toHaveLength(1)
    expect(stripe.prices).toHaveLength(2)
    expect(stripe.prices[1].params).toMatchObject({ product: stripe.products[0].id, unit_amount: 12990 })
    expect(stripe.prices[0].active).toBe(false)
    expect(stripe.checkouts[1].line_items).toEqual([{ price: stripe.prices[1].id, quantity: 1 }])

    // Quem já assinava vê o valor que paga; a lista do dono também
    const mine = await api().get('/subscriptions').set(bearer(first.token)).expect(200)
    expect(mine.body.subscriptions[0].plan.priceCents).toBe(9990)
    const subscribers = await api().get(`/owner/plans/${planId}/subscribers`).set(biz.auth).expect(200)
    expect(subscribers.body.subscribers[0].priceCents).toBe(9990)

    // Voltar ao valor antigo também cria um preço novo (o antigo está arquivado)
    await api().patch(`/owner/plans/${planId}`).set(biz.auth).send({ priceCents: 9990 }).expect(200)
    await checkout((await createClient()).token, planId).expect(200)
    expect(stripe.prices).toHaveLength(3)
    expect(stripe.prices[1].active).toBe(false)
  })

  it('o pagamento é gravado no estabelecimento da assinatura', async () => {
    const bizA = await createBusinessWithTeam('Barbearia A')
    const bizB = await createBusinessWithTeam('Barbearia B')
    const client = await createClient()
    const planA = await createPlan(bizA)
    const planB = await createPlan(bizB, 7000)
    await connectPlanEstablishment(planA, 'acct_a')
    await connectPlanEstablishment(planB, 'acct_b')

    await checkout(client.token, planB).expect(200)
    expect(stripe.checkouts[0].subscription_data!.transfer_data).toEqual({ destination: 'acct_b' })
    stripe.subscriptions.set(
      'sub_b',
      stripeSubscription({
        id: 'sub_b',
        start: new Date('2026-12-01T03:00:00Z'),
        end: new Date('2027-01-01T03:00:00Z'),
        metadata: { planId: planB, clientId: client.user.id },
        priceCents: 7000,
      }),
    )
    await sendStripeEvent('invoice.paid', {
      id: 'in_b_1',
      amount_paid: 7000,
      created: Math.floor(Date.parse('2026-12-01T12:00:00Z') / 1000),
      status_transitions: { paid_at: Math.floor(Date.parse('2026-12-01T12:01:00Z') / 1000) },
      parent: { subscription_details: { subscription: 'sub_b' } },
    }).expect(200)

    const establishmentB = await prisma.establishment.findFirstOrThrow({ where: { stripeAccountId: 'acct_b' } })
    const payments = await prisma.planPayment.findMany()
    expect(payments).toMatchObject([{ establishmentId: establishmentB.id, amountCents: 7000, stripeInvoiceId: 'in_b_1' }])
    expect((await prisma.subscription.findFirstOrThrow()).priceCents).toBe(7000)
  })
})

describe('Connect: demonstração', { timeout: 60_000 }, () => {
  it('o dono demo vê o card, mas não conecta; os planos da demo vão para a conta de teste', async () => {
    await seedDemo(prisma)
    const token = (await api().post('/auth/login').send({ email: DEMO_OWNER_EMAIL, password: DEMO_PASSWORD }).expect(200))
      .body.token as string

    const account = await api().get('/owner/payments-account').set(bearer(token)).expect(200)
    expect(account.body).toEqual({ state: 'NOT_CONNECTED', demo: true, available: false })
    const refused = await api().post('/owner/payments-account/onboarding-link').set(bearer(token)).expect(403)
    expect(refused.body.message).toBe(DEMO_CONNECT_MESSAGE)
    await api().post('/owner/payments-account/dashboard-link').set(bearer(token)).expect(403)
    expect(stripe.accountParams).toHaveLength(0)

    // Visitante com conta de verdade testa o pagamento: vai para a conta de teste da demo
    const page = (await api().get(`/public/establishments/${DEMO_SLUG}`).expect(200)).body
    expect(page.plans.every((p: { canSubscribe: boolean }) => p.canSubscribe)).toBe(true)
    const visitor = await createClient()
    await checkout(visitor.token, page.plans[0].id).expect(200)
    expect(stripe.checkouts[0].subscription_data!.transfer_data).toEqual({ destination: env.STRIPE_DEMO_ACCOUNT_ID })

    // Sem a conta de teste configurada, a demo fica sem "Assinar"
    const saved = env.STRIPE_DEMO_ACCOUNT_ID
    env.STRIPE_DEMO_ACCOUNT_ID = undefined
    try {
      const without = (await api().get(`/public/establishments/${DEMO_SLUG}`).expect(200)).body
      expect(without.plans[0].canSubscribe).toBe(false)
    } finally {
      env.STRIPE_DEMO_ACCOUNT_ID = saved
    }
  })
})
