import { Router } from 'express'
import { z } from 'zod'
import { namesOf, serviceNamesSelect } from '../lib/appointment-services.js'
import { HttpError } from '../lib/http-error.js'
import { isUniqueViolation, prisma } from '../lib/prisma.js'
import { canStillReview, commentField, ratingField, REVIEW_WINDOW_DAYS, reviewDeadline } from '../lib/reviews.js'
import { getAuthUser, requireAuth, requireRole } from '../middlewares/auth.js'
import { assertDemoCanUse } from '../demo/demo-scope.js'

/** The client's reviews: rate a completed booking, edit and delete. */
export const reviewsRouter = Router()

reviewsRouter.use(requireAuth, requireRole('CLIENT'))

/** What the client gets back of their review. */
const ownReviewSelect = {
  id: true,
  appointmentId: true,
  rating: true,
  comment: true,
  reply: true,
  repliedAt: true,
  createdAt: true,
  updatedAt: true,
} as const

const createSchema = z.object({
  appointmentId: z.string({ error: 'Agendamento não encontrado' }).min(1, 'Agendamento não encontrado'),
  rating: ratingField,
  comment: commentField,
})

const updateSchema = z.object({
  rating: ratingField.optional(),
  comment: commentField.optional(),
})

const ALREADY_REVIEWED = new HttpError(409, 'Você já avaliou este atendimento.')
const TOO_LATE = new HttpError(
  400,
  'O prazo para avaliar este atendimento acabou (até 30 dias depois do atendimento).',
)

/**
 * The most recent completed booking that still can be reviewed and wasn't yet
 * (the "Como foi seu atendimento?" card on the client's home). null if none.
 */
reviewsRouter.get('/pending', async (req, res) => {
  const clientId = getAuthUser(req).id
  const now = new Date()

  const appointment = await prisma.appointment.findFirst({
    where: {
      clientId,
      status: 'COMPLETED',
      review: null,
      endsAt: { lte: now, gt: new Date(now.getTime() - REVIEW_WINDOW_DAYS * 86_400_000) },
    },
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      services: serviceNamesSelect,
      professional: { select: { name: true, avatarUrl: true } },
      establishment: { select: { name: true, slug: true, logoUrl: true, timezone: true } },
    },
    orderBy: { endsAt: 'desc' },
  })

  if (!appointment) {
    res.json({ appointment: null })
    return
  }
  const { services, ...rest } = appointment
  res.json({ appointment: { ...rest, serviceName: namesOf(services) } })
})

reviewsRouter.post('/', async (req, res) => {
  const clientId = getAuthUser(req).id
  const data = createSchema.parse(req.body)

  // Only the client's own booking (someone else's is "not found")
  const appointment = await prisma.appointment.findFirst({
    where: { id: data.appointmentId, clientId },
    select: { id: true, status: true, endsAt: true, establishmentId: true, review: { select: { id: true } } },
  })
  if (!appointment) throw new HttpError(404, 'Agendamento não encontrado')
  await assertDemoCanUse(clientId, appointment.establishmentId)
  if (appointment.review) throw ALREADY_REVIEWED
  if (appointment.status !== 'COMPLETED') {
    throw new HttpError(400, 'Só dá para avaliar um atendimento concluído.')
  }
  if (!canStillReview(appointment)) throw TOO_LATE

  try {
    const review = await prisma.review.create({
      data: {
        appointmentId: appointment.id,
        establishmentId: appointment.establishmentId,
        clientId,
        rating: data.rating,
        comment: data.comment,
      },
      select: ownReviewSelect,
    })
    res.status(201).json({ review })
  } catch (error) {
    // Two taps at the same time: the database keeps only one
    if (isUniqueViolation(error)) throw ALREADY_REVIEWED
    throw error
  }
})

/** Finds the client's own review (someone else's is "not found"). */
async function findOwnReview(id: string, clientId: string) {
  const review = await prisma.review.findFirst({
    where: { id, clientId },
    select: { id: true, appointment: { select: { status: true, endsAt: true } } },
  })
  if (!review) throw new HttpError(404, 'Avaliação não encontrada')
  return review
}

/** Edits stars and/or comment, within the same 30 days. */
reviewsRouter.patch('/:id', async (req, res) => {
  const clientId = getAuthUser(req).id
  const data = updateSchema.parse(req.body)
  const review = await findOwnReview(req.params.id, clientId)

  if (reviewDeadline(review.appointment.endsAt) <= new Date()) {
    throw new HttpError(400, 'O prazo para editar esta avaliação acabou (até 30 dias depois do atendimento).')
  }

  const updated = await prisma.review.update({
    where: { id: review.id },
    data: { rating: data.rating, comment: data.comment },
    select: ownReviewSelect,
  })
  res.json({ review: updated })
})

/** The client can always delete their own review. */
reviewsRouter.delete('/:id', async (req, res) => {
  const clientId = getAuthUser(req).id
  const review = await findOwnReview(req.params.id, clientId)
  await prisma.review.delete({ where: { id: review.id } })
  res.status(204).end()
})
