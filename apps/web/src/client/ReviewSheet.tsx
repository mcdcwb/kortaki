import { useState } from 'react'
import { BottomSheet } from '../components/BottomSheet'
import { Button } from '../components/Button'
import { TextAreaField } from '../components/fields'
import { FormAlert } from '../components/FormAlert'
import { StarsInput } from '../components/Stars'
import { useFormSubmit } from '../lib/use-form-submit'
import { useSaveReview, type OwnReview } from './queries'

const MAX_COMMENT = 500

type Props = {
  open: boolean
  onClose: () => void
  appointmentId: string
  establishmentName: string
  /** "Corte com Rafael" */
  subtitle: string
  /** Editing: the review the client already made */
  review?: OwnReview | null
  /** Stars already tapped (e.g. on the card of "Início") */
  initialRating?: number
  onSaved?: () => void
}

/** Card to rate a visit: stars + optional comment. Also edits and deletes. */
export function ReviewSheet({ open, onClose, ...props }: Props) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={props.review ? 'Sua avaliação' : 'Avaliar atendimento'}
      subtitle={`${props.establishmentName} · ${props.subtitle}`}
    >
      {/* key: a fresh form every time it opens */}
      {open && <ReviewForm key={props.appointmentId} onClose={onClose} {...props} />}
    </BottomSheet>
  )
}

function ReviewForm({
  onClose,
  appointmentId,
  review,
  initialRating,
  onSaved,
}: Omit<Props, 'open' | 'establishmentName' | 'subtitle'>) {
  const save = useSaveReview()
  const [rating, setRating] = useState(review?.rating ?? initialRating ?? 0)
  const [comment, setComment] = useState(review?.comment ?? '')
  const [missingRating, setMissingRating] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    const data = { rating, comment: comment.trim() }
    await save.mutateAsync(
      review ? { kind: 'update', reviewId: review.id, data } : { kind: 'create', appointmentId, data },
    )
    onSaved?.()
    onClose()
  })

  async function handleDelete() {
    if (!review || !window.confirm('Apagar sua avaliação?')) return
    setDeleteError(null)
    try {
      await save.mutateAsync({ kind: 'delete', reviewId: review.id })
      onClose()
    } catch {
      setDeleteError('Não foi possível apagar. Tente novamente.')
    }
  }

  return (
    <form
      onSubmit={(event) => {
        if (rating === 0) {
          event.preventDefault()
          setMissingRating(true)
          return
        }
        handleSubmit(event)
      }}
      className="space-y-4"
      noValidate
    >
      <StarsInput
        value={rating}
        onChange={(value) => {
          setRating(value)
          setMissingRating(false)
          clearFieldError('rating')
        }}
      />
      {(missingRating || fieldErrors.rating) && (
        <p className="-mt-2 text-center text-sm text-red-600">{fieldErrors.rating ?? 'Toque nas estrelas para dar sua nota'}</p>
      )}

      <TextAreaField
        label="Comentário (opcional)"
        placeholder="Conte como foi o atendimento"
        value={comment}
        maxLength={MAX_COMMENT}
        onChange={(e) => {
          setComment(e.target.value)
          clearFieldError('comment')
        }}
        error={fieldErrors.comment}
        hint={`${comment.length}/${MAX_COMMENT}`}
      />

      {review?.reply && (
        <div className="rounded-xl bg-zinc-50 px-4 py-3">
          <p className="text-sm font-semibold text-zinc-900">Resposta do estabelecimento</p>
          <p className="mt-0.5 whitespace-pre-line text-sm text-zinc-700">{review.reply}</p>
        </div>
      )}

      <FormAlert message={formError ?? deleteError} />

      <Button type="submit" loading={submitting}>
        {review ? 'Salvar' : 'Enviar avaliação'}
      </Button>
      {review && (
        <button
          type="button"
          onClick={handleDelete}
          disabled={save.isPending}
          className="flex h-10 w-full items-center justify-center rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
        >
          Apagar avaliação
        </button>
      )}
    </form>
  )
}
