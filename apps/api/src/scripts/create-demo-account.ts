import { randomUUID } from 'node:crypto'
import { DEMO_NAME, DEMO_SLUG } from '../demo/demo-accounts.js'
import { env } from '../env.js'
import { newAccountParams, statusOf } from '../lib/connect.js'
import { prisma } from '../lib/prisma.js'
import { paymentsEnabled, stripeApi } from '../lib/stripe.js'

// npm run stripe:demo-account -> the TEST connected account that receives the demo
// barbershop's plans (STRIPE_DEMO_ACCOUNT_ID), so visitors can try the Checkout.
// - Without STRIPE_DEMO_ACCOUNT_ID: creates the account and prints its id (acct_...).
// - With it: prints a new sign-up link to finish (or check) that account.
// Open the link, fill in Stripe's sign-up with its test data, and put the id in the
// .env (computer) and on Render (STRIPE_DEMO_ACCOUNT_ID). Never prints keys.

try {
  if (!paymentsEnabled) throw new Error('Preencha STRIPE_SECRET_KEY e STRIPE_WEBHOOK_SECRET antes.')
  const stripe = stripeApi()
  const page = `${env.WEB_URL[0]}/${DEMO_SLUG}`

  let accountId = env.STRIPE_DEMO_ACCOUNT_ID
  if (accountId) {
    const status = statusOf(await stripe.getAccount(accountId))
    console.log(`\nConta da demo: ${accountId} (${status === 'ACTIVE' ? 'ativa' : 'cadastro pendente'})`)
  } else {
    accountId = (
      await stripe.createAccount(
        newAccountParams({ email: null, name: DEMO_NAME, pageUrl: page, metadata: { demo: 'true' } }),
        `demo-account-${randomUUID()}`,
      )
    ).id
    console.log(`\nConta criada: ${accountId}\nColoque em STRIPE_DEMO_ACCOUNT_ID (apps/api/.env e Render).`)
  }

  const link = await stripe.createAccountLink({
    account: accountId,
    type: 'account_onboarding',
    refresh_url: page,
    return_url: page,
  })
  console.log(`\nCadastro no Stripe (use os dados de teste que ele oferece; o link vale uma vez só):\n${link.url}\n`)
} catch (error) {
  console.error('Não foi possível preparar a conta da demo:', error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
