import { MessageSquare, Star } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/Button'
import { TextAreaField } from '../../components/fields'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { ReviewItem } from '../../components/ReviewItem'
import { formatRating, reviewCountLabel, Stars } from '../../components/Stars'
import { useFormSubmit } from '../../lib/use-form-submit'
import { useOwnerReviews, useReplyReview, type OwnerReview } from '../queries'

const MAX_REPLY = 500

/** Ajustes → Avaliações: average, every review and the reply to each one. */
export function OwnerReviewsPage() {
  const { data, isPending, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useOwnerReviews()
  const summary = data?.pages[0].summary
  const reviews = data?.pages.flatMap((page) => page.reviews) ?? []

  return (
    <>
      <PageHeader
        title="Avaliações"
        subtitle="O que os clientes acharam. Você pode responder cada avaliação."
        backTo="/painel/ajustes"
      />

      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : !summary || summary.average === null ? (
        <div className="flex flex-col items-center rounded-2xl bg-white px-6 py-8 text-center ring-1 ring-zinc-200">
          <Star className="size-10 text-zinc-300" aria-hidden />
          <p className="mt-3 font-medium text-zinc-900">Nenhuma avaliação ainda</p>
          <p className="mt-1 text-sm text-zinc-500">
            Depois que você marcar um atendimento como concluído, o cliente pode avaliar.
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-4 rounded-2xl bg-white px-5 py-4 ring-1 ring-zinc-200">
            <p className="text-4xl font-semibold text-zinc-900">{formatRating(summary.average)}</p>
            <div>
              <Stars rating={summary.average} size="size-5" />
              <p className="mt-0.5 text-sm text-zinc-500">{reviewCountLabel(summary.count)}</p>
            </div>
          </div>

          <div className="mt-4 divide-y divide-zinc-100 rounded-2xl bg-white px-5 ring-1 ring-zinc-200">
            {reviews.map((review) => (
              <ReviewItem
                key={review.id}
                review={review}
                replySlot={<Reply review={review} />}
              />
            ))}
          </div>

          {hasNextPage && (
            <Button variant="secondary" className="mt-4" loading={isFetchingNextPage} onClick={() => fetchNextPage()}>
              Carregar mais
            </Button>
          )}
        </>
      )}
    </>
  )
}

/** The reply (with "Editar"), or the "Responder" button. */
function Reply({ review }: { review: OwnerReview }) {
  const [editing, setEditing] = useState(false)

  if (editing) return <ReplyForm review={review} onDone={() => setEditing(false)} />

  if (!review.reply) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl border border-zinc-300 px-4 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
      >
        <MessageSquare className="size-4" aria-hidden />
        Responder
      </button>
    )
  }

  return (
    <div className="mt-3 rounded-xl bg-zinc-50 px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-zinc-900">Sua resposta</p>
        <button type="button" onClick={() => setEditing(true)} className="text-sm font-semibold text-zinc-600 underline">
          Editar
        </button>
      </div>
      <p className="mt-0.5 whitespace-pre-line break-words text-sm text-zinc-700">{review.reply}</p>
    </div>
  )
}

function ReplyForm({ review, onDone }: { review: OwnerReview; onDone: () => void }) {
  const reply = useReplyReview()
  const [text, setText] = useState(review.reply ?? '')
  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    await reply.mutateAsync({ id: review.id, reply: text.trim() })
    onDone()
  })

  return (
    <form onSubmit={handleSubmit} className="mt-3 space-y-3" noValidate>
      <TextAreaField
        label="Sua resposta (aparece na página do negócio)"
        value={text}
        maxLength={MAX_REPLY}
        autoFocus
        onChange={(e) => {
          setText(e.target.value)
          clearFieldError('reply')
        }}
        error={fieldErrors.reply}
        hint={`${text.length}/${MAX_REPLY}`}
      />
      <FormAlert message={formError} />
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={onDone} className="h-10 text-sm">
          Cancelar
        </Button>
        <Button type="submit" loading={submitting} disabled={!text.trim()} className="h-10 text-sm">
          {review.reply ? 'Salvar' : 'Responder'}
        </Button>
      </div>
    </form>
  )
}
