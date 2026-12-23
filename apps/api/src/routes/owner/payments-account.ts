import { Router } from 'express'
import { env } from '../../env.js'
import { isDemoEmail } from '../../demo/demo-scope.js'
import { accountState, newAccountParams, refreshAccount } from '../../lib/connect.js'
import { HttpError } from '../../lib/http-error.js'
import { prisma } from '../../lib/prisma.js'
import { siteAddress } from '../../lib/site.js'
import { paymentsEnabled, stripeApi } from '../../lib/stripe.js'
import { getEstablishmentId } from '../../middlewares/owner.js'

/**
 * "Receber pagamentos" (Ajustes): the business's own Stripe account, where the
 * money of its plans goes. Sign-up happens on Stripe's own pages (hosted
 * onboarding); the status is kept up to date by the Connect webhook
 * (routes/stripe-webhook.ts) and checked again here while it's pending.
 */
export const paymentsAccountRouter = Router()

export const DEMO_CONNECT_MESSAGE = 'Na demonstração não dá para conectar uma conta.'
const UNAVAILABLE_MESSAGE = 'O pagamento online não está disponível no momento.'

async function loadEstablishment(id: string) {
  return prisma.establishment.findUniqueOrThrow({
    where: { id },
    select: {
      id: true,
      name: true,
      slug: true,
      stripeAccountId: true,
      stripeAccountStatus: true,
      owner: { select: { email: true } },
    },
  })
}

paymentsAccountRouter.get('/', async (req, res) => {
  const establishment = await loadEstablishment(getEstablishmentId(req))
  const demo = isDemoEmail(establishment.owner.email)
  let state = accountState(establishment)

  // Pending: maybe the owner just finished on Stripe and the notice hasn't arrived yet
  if (state === 'PENDING' && paymentsEnabled && establishment.stripeAccountId) {
    try {
      state = (await refreshAccount(establishment.stripeAccountId)) === 'ACTIVE' ? 'ACTIVE' : 'PENDING'
    } catch (error) {
      console.error('Stripe: não foi possível consultar a conta do estabelecimento', (error as Error).name)
    }
  }

  res.json({ state, demo, available: paymentsEnabled && !demo })
})

/**
 * Link to Stripe's sign-up page. Creates the account the first time; later
 * (sign-up left incomplete, or Stripe asking for something new) it continues.
 */
paymentsAccountRouter.post('/onboarding-link', async (req, res) => {
  const establishment = await loadEstablishment(getEstablishmentId(req))
  if (isDemoEmail(establishment.owner.email)) throw new HttpError(403, DEMO_CONNECT_MESSAGE)
  if (!paymentsEnabled) throw new HttpError(503, UNAVAILABLE_MESSAGE)
  if (establishment.stripeAccountStatus === 'ACTIVE') throw new HttpError(409, 'Sua conta já está ativa.')

  let accountId = establishment.stripeAccountId
  if (!accountId) {
    const account = await stripeApi().createAccount(
      newAccountParams({
        email: establishment.owner.email,
        name: establishment.name,
        pageUrl: `${env.WEB_URL[0]}/${establishment.slug}`,
        metadata: { establishmentId: establishment.id },
      }),
      // Two taps at the same moment get the same account
      `connect-account-${establishment.id}`,
    )
    accountId = account.id
    await prisma.establishment.update({
      where: { id: establishment.id },
      data: { stripeAccountId: accountId, stripeAccountStatus: 'PENDING' },
    })
  }

  const site = siteAddress(req.header('origin'))
  const link = await stripeApi().createAccountLink({
    account: accountId,
    type: 'account_onboarding',
    // The link expired or was already used: the screen asks for a new one by itself
    refresh_url: `${site}/painel/ajustes?stripe=expirou`,
    // Coming back doesn't mean it's complete: the status comes from Stripe
    return_url: `${site}/painel/ajustes?stripe=voltou`,
  })
  res.json({ url: link.url })
})

/** Single-use link into the business's Stripe dashboard (payments and payouts). */
paymentsAccountRouter.post('/dashboard-link', async (req, res) => {
  const establishment = await loadEstablishment(getEstablishmentId(req))
  if (isDemoEmail(establishment.owner.email)) throw new HttpError(403, DEMO_CONNECT_MESSAGE)
  if (!paymentsEnabled) throw new HttpError(503, UNAVAILABLE_MESSAGE)
  if (accountState(establishment) !== 'ACTIVE' || !establishment.stripeAccountId) {
    throw new HttpError(409, 'Conclua o cadastro no Stripe para ver o painel.')
  }

  const link = await stripeApi().createLoginLink(establishment.stripeAccountId)
  res.json({ url: link.url })
})
