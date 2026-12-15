import { Router } from 'express'
import { HttpError } from '../lib/http-error.js'
import { prisma } from '../lib/prisma.js'
import { getAuthUser, requireAuth, requireRole } from '../middlewares/auth.js'
import { assertDemoCanUse } from '../demo/demo-scope.js'

/** Establishments the client marked with the heart. Clients only. */
export const favoritesRouter = Router()

favoritesRouter.use(requireAuth, requireRole('CLIENT'))

favoritesRouter.get('/', async (req, res) => {
  const userId = getAuthUser(req).id

  const favorites = await prisma.favorite.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: {
      createdAt: true,
      establishment: { select: { name: true, slug: true, logoUrl: true, city: true, state: true } },
    },
  })

  res.json({
    establishments: favorites.map((f) => ({ ...f.establishment, favoritedAt: f.createdAt })),
  })
})

/** The establishment's id from its link (404 if it doesn't exist). */
async function establishmentIdOf(slug: string) {
  const establishment = await prisma.establishment.findUnique({
    where: { slug: slug.toLowerCase() },
    select: { id: true },
  })
  if (!establishment) throw new HttpError(404, 'Estabelecimento não encontrado')
  return establishment.id
}

// The routes use the establishment's link (slug), like the public page.
// The favorite itself is saved by id, so it survives a change of link.

/** Marks as favorite. Marking twice is not an error. */
favoritesRouter.put('/:slug', async (req, res) => {
  const userId = getAuthUser(req).id
  const establishmentId = await establishmentIdOf(req.params.slug)
  await assertDemoCanUse(userId, establishmentId)

  await prisma.favorite.upsert({
    where: { userId_establishmentId: { userId, establishmentId } },
    create: { userId, establishmentId },
    update: {},
  })

  res.status(204).end()
})

/** Removes from favorites. Removing one that isn't there is not an error. */
favoritesRouter.delete('/:slug', async (req, res) => {
  const userId = getAuthUser(req).id
  const establishmentId = await establishmentIdOf(req.params.slug)

  await prisma.favorite.deleteMany({ where: { userId, establishmentId } })

  res.status(204).end()
})
