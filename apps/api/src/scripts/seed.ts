import { DEMO_CLIENT_EMAIL, DEMO_OWNER_EMAIL, DEMO_PASSWORD } from '../demo/demo-accounts.js'
import { seedDemo } from '../demo/seed-demo.js'
import { prisma } from '../lib/prisma.js'

// npm run db:seed -> recreates the demo barbershop. Other accounts are not touched.

try {
  const result = await seedDemo(prisma)
  console.log(`
Dados de demonstração criados!

  Página:        /${result.slug}
  Agendamentos:  ${result.appointments} (${result.upcoming} próximos, ${result.multiService} com mais de um serviço)
  Avaliações:    ${result.reviews}
  Planos:        ${result.plans} (${result.covered} agendamentos cobertos por plano)
  Fictícios:     ${result.fictional.created} estabelecimentos para a busca${result.fictional.skipped ? ` (${result.fictional.skipped} pulados: link já usado por um estabelecimento de verdade)` : ''}

  Dono:          ${DEMO_OWNER_EMAIL} / ${DEMO_PASSWORD}
  Cliente:       ${DEMO_CLIENT_EMAIL} / ${DEMO_PASSWORD}
`)
} catch (error) {
  console.error('Não foi possível criar os dados de demonstração:', error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
