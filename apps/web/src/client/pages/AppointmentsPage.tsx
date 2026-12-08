import { CalendarDays } from 'lucide-react'
import { useState } from 'react'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { ApiError } from '../../lib/api'
import { AppointmentCard } from '../AppointmentCard'
import { useCancelAppointment, useMyAppointments, type ClientAppointment } from '../queries'

export function AppointmentsPage() {
  const { data, isPending, error, refetch } = useMyAppointments()

  return (
    <>
      <PageHeader title="Agendamentos" />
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
                  <UpcomingCard key={a.id} appointment={a} />
                ))}
              </div>
            )}
          </section>

          {data.past.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-semibold text-zinc-900">Histórico</h2>
              <div className="space-y-3">
                {data.past.map((a) => (
                  <AppointmentCard key={a.id} appointment={a} past />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  )
}

function UpcomingCard({ appointment }: { appointment: ClientAppointment }) {
  const cancel = useCancelAppointment()
  const [error, setError] = useState<string | null>(null)
  // Once it has started it can't be cancelled (the API also checks)
  const started = new Date(appointment.startsAt) <= new Date()

  async function handleCancel() {
    if (!window.confirm(`Cancelar ${appointment.service.name} em ${appointment.establishment.name}?`)) return
    setError(null)
    try {
      await cancel.mutateAsync(appointment.id)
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
            <button
              type="button"
              onClick={handleCancel}
              disabled={cancel.isPending}
              className="flex h-10 flex-1 items-center justify-center rounded-xl border border-zinc-300 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
            >
              {cancel.isPending ? 'Cancelando...' : 'Cancelar'}
            </button>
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
