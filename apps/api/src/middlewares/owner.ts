import type { Request, RequestHandler } from 'express'
import { HttpError } from '../lib/http-error.js'
import { prisma } from '../lib/prisma.js'
import { getAuthUser } from './auth.js'

/**
 * Must come after requireAuth + requireRole('OWNER'). Finds the owner's
 * establishment, so every owner route works only with the owner's own data.
 */
export const loadOwnerEstablishment: RequestHandler = async (req, _res, next) => {
  const { id } = getAuthUser(req)

  const establishment = await prisma.establishment.findUnique({
    where: { ownerId: id },
    select: { id: true },
  })
  if (!establishment) throw new HttpError(404, 'Estabelecimento não encontrado')

  req.establishmentId = establishment.id
  next()
}

/** The owner's establishment id, for routes behind loadOwnerEstablishment. */
export function getEstablishmentId(req: Request): string {
  if (!req.establishmentId) throw new HttpError(404, 'Estabelecimento não encontrado')
  return req.establishmentId
}
