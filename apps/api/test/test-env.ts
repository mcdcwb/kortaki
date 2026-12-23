import 'dotenv/config'
import os from 'node:os'
import path from 'node:path'

/** Separate database for tests: it is wiped before every test. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://kortaki:kortaki@localhost:5432/kortaki_test?schema=public'

// Safety: never run the tests (which erase data) against a non-test database.
const dbName = new URL(TEST_DATABASE_URL).pathname.slice(1)
if (!dbName.endsWith('_test')) {
  throw new Error(`TEST_DATABASE_URL precisa apontar para um banco terminado em "_test" (recebido: "${dbName}")`)
}

export const testEnv = {
  DATABASE_URL: TEST_DATABASE_URL,
  JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
  API_PUBLIC_URL: 'http://localhost:3333',
  UPLOADS_DIR: path.join(os.tmpdir(), 'kortaki-test-uploads'),
  // Test-only keys (nothing is really sent: the tests replace the sender)
  VAPID_PUBLIC_KEY: 'BMyiw-VXshbxiE2H--qrqcNYbQhobK_TdAwDmNrmqAJ2ugEfOOzc78x8X2bBDMlB-zEhotkobNSI1BJxslS1h2k',
  VAPID_PRIVATE_KEY: 'PC1Lg2_MgO8cHeuPkMxv3nuv8pBXGuQGfZDAXyCs1jg',
  CRON_SECRET: 'segredo-dos-testes-com-mais-de-20-letras',
  // Fake Stripe keys: the tests replace the calls to Stripe (test/stripe-fake.ts)
  STRIPE_SECRET_KEY: 'sk_test_chave_falsa_dos_testes',
  STRIPE_WEBHOOK_SECRET: 'whsec_segredo_falso_dos_testes',
  STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_segredo_falso_do_connect',
  STRIPE_DEMO_ACCOUNT_ID: 'acct_demo_dos_testes',
  KORTAKI_FEE_PERCENT: '0',
}
