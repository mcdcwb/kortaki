import { backfillCoordinates } from '../lib/geocode-backfill.js'
import { prisma } from '../lib/prisma.js'

// npm run geocode:backfill -> fills in the map position of the businesses that don't have one.
// Run once after the migration (GitHub: Actions > "Preencher coordenadas" > Run workflow).
// Safe to run again: it only looks at businesses still without a position.
// Prints only the links (slugs), never addresses.

try {
  const { found, notFound, failed, skipped } = await backfillCoordinates(prisma)
  console.log(`
Coordenadas preenchidas: ${found.length}
Endereço não encontrado: ${notFound.length}${notFound.length ? ` (o dono marca no mapa em Ajustes: ${notFound.join(', ')})` : ''}
Sem resposta do serviço: ${failed.length}${failed.length ? ` (rode de novo mais tarde: ${failed.join(', ')})` : ''}
Pulados (sem endereço ou já procurados): ${skipped}
`)
  if (failed.length) process.exitCode = 1
} catch (error) {
  console.error('Não foi possível preencher as coordenadas:', error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
