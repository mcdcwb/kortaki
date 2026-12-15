import { CalendarDays, ChevronDown, History, Star, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useLocation } from 'react-router'
import { FormAlert } from '../../components/FormAlert'
import { Stars } from '../../components/Stars'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { ApiError } from '../../lib/api'
import { namesOf } from '../../lib/services'
import { AddToCalendarButton } from '../AddToCalendarButton'
import { AppointmentCard } from '../AppointmentCard'
import { useCancelAppointment, useMyAppointments, type ClientAppointment } from '../queries'
import { ClientHeader } from '../ClientHeader'
import { ReviewSheet } from '../ReviewSheet'

/** Address of one booking on this screen, e.g. /agendamentos#agendamento-123 (used by the reminders). */
const anchorOf = (id: string) => `agendamento-${id}`

/** Opened from a reminder: scroll to the booking and highlight it for a moment. */
function useHighlightFromAddress(ready: boolean) {
  const { hash } = useLocation()
  const [highlighted, setHighlighted] = useState<string | null>(null)

  useEffect(() => {
    const target = hash.slice(1)
    if (!ready || !target) return
    document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setHighlighted(target)
    const timer = setTimeout(() => setHighlighted(null), 3000)
    return () => clearTimeout(timer)
  }, [hash, ready])

  return (id: string) =>
    `scroll-mt-6 rounded-2xl transition-shadow duration-500 ${
      highlighted === anchorOf(id) ? 'ring-2 ring-zinc-900 ring-offset-2 ring-offset-zinc-50' : ''
    }`
}

export function AppointmentsPage() {
  const { data, isPending, error, refetch } = useMyAppointments()
  const highlightClass = useHighlightFromAddress(Boolean(data))
  const [cancelledNotice, setCancelledNotice] = useState(0)

  return (
    <>
      <ClientHeader title="Agendamentos" backTo="/inicio" />
      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="mb-3 text-lg font-semibold text-zinc-900">Próximos</h2>
            {data.upcoming.length === 0 ? (
              <div className="flex flex-col items-center rounded-2xl bg-white px-6 py-8 text-center ring-1 ring-zinc-200">
                <CalendarDays className="size-10 text-zinc-300" aria-hidden />
                <p className="mt-3 font-medium text-zinc-900">Nenhum horário marcado</p>
                <p className="mt-1 text-sm text-zinc-500">Seus próximos agendamentos aparecem aqui.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {data.upcoming.map((a) => (
                  <div key={a.id} id={anchorOf(a.id)} className={highlightClass(a.id)}>
                    <UpcomingCard appointment={a} onCancelled={() => setCancelledNotice(Date.now())} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <HistorySection past={data.past} highlightClass={highlightClass} />
        </div>
      )}

      {cancelledNotice > 0 && <CancelledNotice key={cancelledNotice} onClose={() => setCancelledNotice(0)} />}
    </>
  )
}

/** "Histórico" opens and closes with the arrow on the right. Starts closed. */
function HistorySection({ past, highlightClass }: { past: ClientAppointment[]; highlightClass: (id: string) => string }) {
  const { hash } = useLocation()
  // Exception: opened from a reminder of a booking that is already in the history
  const [open, setOpen] = useState(() => past.some((a) => `#${anchorOf(a.id)}` === hash))
  const listId = useId()

  return (
    <section>
      <h2 className="mb-3">
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-controls={listId}
          className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between rounded-xl px-2 py-1 text-lg font-semibold text-zinc-900 hover:bg-zinc-100"
        >
          Histórico ({past.length})
          <ChevronDown
            className={`size-5 text-zinc-500 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden
          />
        </button>
      </h2>
      <div id={listId} hidden={!open}>
        {past.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl bg-white px-6 py-8 text-center ring-1 ring-zinc-200">
            <History className="size-10 text-zinc-300" aria-hidden />
            <p className="mt-3 text-sm text-zinc-500">Seus agendamentos concluídos e cancelados aparecerão aqui.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {past.map((a) => (
              <div key={a.id} id={anchorOf(a.id)} className={highlightClass(a.id)}>
                <PastCard appointment={a} />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

/** After cancelling: a reminder to also remove the event from the phone's calendar. */
function CancelledNotice({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 10_000)
    return () => clearTimeout(timer)
  }, [onClose])

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 mx-auto flex w-[calc(100%-2.5rem)] max-w-md items-start gap-3 rounded-2xl bg-zinc-900 px-4 py-3 text-sm text-white shadow-lg"
    >
      <p className="flex-1">
        <span className="font-semibold">Agendamento cancelado.</span> Lembre de apagar o evento da sua agenda.
      </p>
      <button type="button" onClick={onClose} aria-label="Fechar aviso" className="-m-1 rounded-full p-1 hover:bg-white/10">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  )
}

function UpcomingCard({ appointment, onCancelled }: { appointment: ClientAppointment; onCancelled: () => void }) {
  const cancel = useCancelAppointment()
  const [error, setError] = useState<string | null>(null)
  // Once it has started it can't be cancelled (the API also checks)
  const started = new Date(appointment.startsAt) <= new Date()

  async function handleCancel() {
    if (!window.confirm(`Cancelar ${namesOf(appointment.services)} em ${appointment.establishment.name}?`)) return
    setError(null)
    try {
      await cancel.mutateAsync(appointment.id)
      onCancelled()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível cancelar. Tente novamente.')
    }
  }

  return (
    <div>
      <AppointmentCard
        appointment={appointment}
        actions={
          started ? (
            <p className="flex h-10 flex-1 items-center text-sm font-medium text-emerald-700">Acontecendo agora</p>
          ) : (
            <>
              {appointment.calendarPath && (
                <AddToCalendarButton
                  className="flex-1"
                  calendarPath={appointment.calendarPath}
                  event={{
                    startsAt: appointment.startsAt,
                    endsAt: appointment.endsAt,
                    serviceNames: appointment.services.map((s) => s.name),
                    professionalName: appointment.professional.name,
                    establishment: appointment.establishment,
                  }}
                />
              )}
              <button
                type="button"
                onClick={handleCancel}
                disabled={cancel.isPending}
                className="flex h-10 flex-1 items-center justify-center rounded-xl border border-zinc-300 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
              >
                {cancel.isPending ? 'Cancelando...' : 'Cancelar'}
              </button>
            </>
          )
        }
      />
      {error && (
        <div className="mt-2">
          <FormAlert message={error} />
        </div>
      )}
    </div>
  )
}

/** History: completed visits get "Avaliar" (or the stars given, to edit). */
function PastCard({ appointment }: { appointment: ClientAppointment }) {
  const [reviewing, setReviewing] = useState(false)
  const { review, canReview } = appointment
  const showReview = appointment.status === 'COMPLETED' && Boolean(review || canReview)

  return (
    <>
      <AppointmentCard
        appointment={appointment}
        past
        actions={
          showReview &&
          (review ? (
            <button
              type="button"
              onClick={() => setReviewing(true)}
              disabled={!canReview}
              aria-label={canReview ? `Sua nota: ${review.rating} de 5. Editar avaliação` : undefined}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-300 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 disabled:border-transparent disabled:hover:bg-transparent"
            >
              <Stars rating={review.rating} size="size-3.5" />
              {canReview && <span>Editar</span>}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setReviewing(true)}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-zinc-900 text-sm font-semibold text-white hover:bg-zinc-800"
            >
              <Star className="size-4" aria-hidden />
              Avaliar
            </button>
          ))
        }
      />
      {showReview && (
        <ReviewSheet
          open={reviewing}
          onClose={() => setReviewing(false)}
          appointmentId={appointment.id}
          establishmentName={appointment.establishment.name}
          subtitle={`${namesOf(appointment.services)} com ${appointment.professional.name}`}
          review={review}
        />
      )}
    </>
  )
}
