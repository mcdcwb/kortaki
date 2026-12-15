import { z } from 'zod'
import type { Prisma } from '../generated/prisma/client.js'
import { namesOf, serviceNamesSelect } from './appointment-services.js'
import { prisma } from './prisma.js'

// Reviews: the client rates a COMPLETED booking (1 to 5 stars, optional
// comment), once per booking, up to 30 days after it. The owner may reply.

/** How long after the service the client can still review (and edit). */
export const REVIEW_WINDOW_DAYS = 30
export const MAX_COMMENT_LENGTH = 500
export const MAX_REPLY_LENGTH = 500

/** Last moment to review a booking that ended at `endsAt`. */
export function reviewDeadline(endsAt: Date): Date {
  return new Date(endsAt.getTime() + REVIEW_WINDOW_DAYS * 86_400_000)
}

/** Completed, and not too long ago. */
export function canStillReview(appointment: { status: string; endsAt: Date }, now = new Date()): boolean {
  return appointment.status === 'COMPLETED' && reviewDeadline(appointment.endsAt) > now
}

export const ratingField = z
  .number({ error: 'Escolha de 1 a 5 estrelas' })
  .int('Escolha de 1 a 5 estrelas')
  .min(1, 'Escolha de 1 a 5 estrelas')
  .max(5, 'Escolha de 1 a 5 estrelas')

/** Optional text: blank becomes null. */
export const commentField = z
  .string()
  .trim()
  .max(MAX_COMMENT_LENGTH, `O comentário pode ter até ${MAX_COMMENT_LENGTH} caracteres`)
  .nullish()
  .transform((value) => value || null)

/** "Lucas Almeida" -> "Lucas A." (what everyone sees on the business's page). */
export function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/)
  if (parts.length < 2) return parts[0] ?? ''
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`
}

/** What the public page shows of each review. */
export const publicReviewSelect = {
  id: true,
  rating: true,
  comment: true,
  reply: true,
  repliedAt: true,
  createdAt: true,
  client: { select: { name: true, avatarUrl: true } },
  appointment: { select: { services: serviceNamesSelect } },
} as const satisfies Prisma.ReviewSelect

type PublicReviewRow = Prisma.ReviewGetPayload<{ select: typeof publicReviewSelect }>

export function toPublicReview({ client, appointment, ...review }: PublicReviewRow) {
  return {
    ...review,
    clientName: shortName(client.name),
    clientAvatarUrl: client.avatarUrl,
    serviceName: namesOf(appointment.services),
  }
}

/** Average (1 decimal) and how many reviews the business has. */
export async function ratingSummary(establishmentId: string) {
  const result = await prisma.review.aggregate({
    where: { establishmentId },
    _avg: { rating: true },
    _count: { _all: true },
  })
  const average = result._avg.rating
  return {
    average: average === null ? null : Math.round(average * 10) / 10,
    count: result._count._all,
  }
}

export const PAGE_SIZE = 20

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
})
