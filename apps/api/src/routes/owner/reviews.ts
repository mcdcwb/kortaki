import { Router } from 'express'
import { z } from 'zod'
import { namesOf, serviceNamesSelect } from '../../lib/appointment-services.js'
import { HttpError } from '../../lib/http-error.js'
import { prisma } from '../../lib/prisma.js'
import { MAX_REPLY_LENGTH, PAGE_SIZE, pageQuery, ratingSummary } from '../../lib/reviews.js'
import { getEstablishmentId } from '../../middlewares/owner.js'

/** The owner's reviews: average, list and reply. Owners can't delete reviews. */
export const ownerReviewsRouter = Router()

const ownerReviewSelect = {
  id: true,
  rating: true,
  comment: true,
  reply: true,
  repliedAt: true,
  createdAt: true,
  client: { select: { name: true, avatarUrl: true } },
  appointment: { select: { startsAt: true, services: serviceNamesSelect } },
} as const

/** Most recent first, 20 per page. */
ownerReviewsRouter.get('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { page } = pageQuery.parse(req.query)

  const [summary, reviews] = await Promise.all([
    ratingSummary(establishmentId),
    prisma.review.findMany({
      where: { establishmentId },
      select: ownerReviewSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ])

  res.json({
    summary,
    reviews: reviews.map(({ client, appointment, ...review }) => ({
      ...review,
      // The owner sees the client's full name (they know their clients)
      clientName: client.name,
      clientAvatarUrl: client.avatarUrl,
      serviceName: namesOf(appointment.services),
      appointmentStartsAt: appointment.startsAt,
    })),
    hasMore: page * PAGE_SIZE < summary.count,
  })
})

const replySchema = z.object({
  reply: z
    .string({ error: 'Escreva a resposta' })
    .trim()
    .min(1, 'Escreva a resposta')
    .max(MAX_REPLY_LENGTH, `A resposta pode ter até ${MAX_REPLY_LENGTH} caracteres`),
})

/** One reply per review: the first time creates it, the next ones edit it. */
ownerReviewsRouter.put('/:id/reply', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { reply } = replySchema.parse(req.body)

  // Only reviews of the owner's own business (others are "not found")
  const review = await prisma.review.findFirst({
    where: { id: req.params.id, establishmentId },
    select: { id: true },
  })
  if (!review) throw new HttpError(404, 'Avaliação não encontrada')

  const updated = await prisma.review.update({
    where: { id: review.id },
    data: { reply, repliedAt: new Date() },
    select: { id: true, reply: true, repliedAt: true },
  })
  res.json({ review: updated })
})
