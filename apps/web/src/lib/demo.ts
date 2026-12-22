// Demo accounts created by "npm run db:seed" (same values as apps/api/src/demo/demo-accounts.ts)
export const DEMO_PASSWORD = 'demo1234'
export const DEMO_OWNER_EMAIL = 'dono@kortaki.demo'
export const DEMO_CLIENT_EMAIL = 'cliente@kortaki.demo'
export const DEMO_SLUG = 'barbearia-demo'

/** Same text as the API (demo accounts only use the demo barbershop). */
export const DEMO_ONLY_MESSAGE = 'Conta de demonstração: agende na Barbearia Demonstrativa'

/** A demo account on the page of a real business: can't book, favorite, review or subscribe there. */
export const demoBlockedAt = (email: string | undefined, slug: string) =>
  Boolean(email?.endsWith('@kortaki.demo')) && slug !== DEMO_SLUG

/** Same text as the API: the search's fictional businesses (nobody books there). */
export const FICTIONAL_MESSAGE = 'Estabelecimento de demonstração: agende na Barbearia Demonstrativa'
