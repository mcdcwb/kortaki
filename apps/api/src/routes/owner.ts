import { Router } from 'express'
import { HttpError } from '../lib/http-error.js'
import { prisma } from '../lib/prisma.js'
import { getAuthUser, requireAuth, requireRole } from '../middlewares/auth.js'

/** Routes for the business owner's dashboard. Only OWNER users get in. */
export const ownerRouter = Router()

ownerRouter.use(requireAuth, requireRole('OWNER'))

ownerRouter.get('/establishment', async (req, res) => {
  const { id } = getAuthUser(req)

  const establishment = await prisma.establishment.findUnique({
    where: { ownerId: id },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      logoUrl: true,
      coverUrl: true,
      phone: true,
      address: true,
      city: true,
      state: true,
      zipCode: true,
    },
  })
  if (!establishment) throw new HttpError(404, 'Estabelecimento não encontrado')

  res.json({ establishment })
})
