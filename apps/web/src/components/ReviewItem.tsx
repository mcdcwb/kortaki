import type { ReactNode } from 'react'
import { Avatar } from './Avatar'
import { Stars } from './Stars'

export type ReviewView = {
  id: string
  rating: number
  comment: string | null
  reply: string | null
  createdAt: string
  /** "Lucas A." on the public page; the full name for the owner */
  clientName: string
  clientAvatarUrl: string | null
  serviceName: string
}

/** "12 de dezembro de 2026" */
export function formatReviewDate(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso))
}

/** One review: client, stars, date, service, comment and the owner's reply. */
export function ReviewItem({
  review,
  replySlot,
}: {
  review: ReviewView
  /** Replaces the reply block (the owner's reply form) */
  replySlot?: ReactNode
}) {
  return (
    <article className="py-4">
      <div className="flex items-center gap-3">
        <Avatar name={review.clientName} url={review.clientAvatarUrl} size="size-10" textSize="text-base" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-zinc-900">{review.clientName}</p>
          <p className="text-sm text-zinc-500">
            {formatReviewDate(review.createdAt)} · {review.serviceName}
          </p>
        </div>
      </div>
      <div className="mt-2">
        <Stars rating={review.rating} />
      </div>
      {review.comment && <p className="mt-1.5 whitespace-pre-line break-words text-zinc-700">{review.comment}</p>}

      {replySlot ??
        (review.reply && (
          <div className="mt-3 rounded-xl bg-zinc-50 px-4 py-3">
            <p className="text-sm font-semibold text-zinc-900">Resposta do estabelecimento</p>
            <p className="mt-0.5 whitespace-pre-line break-words text-sm text-zinc-700">{review.reply}</p>
          </div>
        ))}
    </article>
  )
}
