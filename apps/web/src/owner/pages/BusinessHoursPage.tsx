import { Copy } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/Button'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { SavedMessage } from '../../components/SavedMessage'
import { Switch } from '../../components/Switch'
import { TextField } from '../../components/TextField'
import { useFormSubmit } from '../../lib/use-form-submit'
import { useBusinessHours, useSaveBusinessHours, type BusinessDay } from '../queries'

const DAY_NAMES = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']

/** The week starts on Monday on screen (Sunday is last). */
const DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0]

const WEEKDAYS_TUE_TO_FRI = [2, 3, 4, 5]

export function BusinessHoursPage() {
  const { data, isPending, error, refetch } = useBusinessHours()

  return (
    <>
      <PageHeader
        title="Horário de funcionamento"
        subtitle="Os clientes só conseguem agendar dentro desses horários."
        backTo="/painel/ajustes"
      />
      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : (
        <WeekForm initialDays={data.days} />
      )}
    </>
  )
}

type DayField = 'opensAt' | 'closesAt' | 'breakStartsAt' | 'breakEndsAt'

function WeekForm({ initialDays }: { initialDays: BusinessDay[] }) {
  const save = useSaveBusinessHours()
  const [days, setDays] = useState(initialDays)
  const [savedAt, setSavedAt] = useState<number | null>(null)

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    const { days: saved } = await save.mutateAsync(toRequest(days))
    setDays(saved)
    setSavedAt(Date.now())
  })

  function updateDay(weekday: number, changes: Partial<BusinessDay>) {
    setDays((current) => current.map((d) => (d.weekday === weekday ? { ...d, ...changes } : d)))
    for (const field of Object.keys(changes)) clearFieldError(`days.${weekday}.${field}`)
  }

  function toggleOpen(day: BusinessDay, open: boolean) {
    // Opening a day with no hours yet: suggest 09:00 to 18:00
    updateDay(day.weekday, {
      open,
      opensAt: day.opensAt ?? '09:00',
      closesAt: day.closesAt ?? '18:00',
    })
  }

  function toggleBreak(day: BusinessDay, hasBreak: boolean) {
    updateDay(day.weekday, hasBreak
      ? { breakStartsAt: '12:00', breakEndsAt: '13:00' }
      : { breakStartsAt: null, breakEndsAt: null })
  }

  /** Copies Monday's hours to Tuesday through Friday. */
  function copyMondayToWeekdays() {
    const monday = days.find((d) => d.weekday === 1)!
    setDays((current) =>
      current.map((d) => (WEEKDAYS_TUE_TO_FRI.includes(d.weekday) ? { ...monday, weekday: d.weekday } : d)),
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <FormAlert message={formError ?? fieldErrors.days ?? null} />

      {DISPLAY_ORDER.map((weekday) => {
        const day = days.find((d) => d.weekday === weekday)!
        const hasBreak = day.breakStartsAt !== null || day.breakEndsAt !== null
        const errorOf = (field: DayField) => fieldErrors[`days.${weekday}.${field}`]

        return (
          <section key={weekday} className="rounded-2xl bg-white p-4 ring-1 ring-zinc-200">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold text-zinc-900">{DAY_NAMES[weekday]}</h2>
              <div className="flex items-center gap-2">
                <span className={`text-sm ${day.open ? 'text-zinc-900' : 'text-zinc-500'}`}>
                  {day.open ? 'Aberto' : 'Fechado'}
                </span>
                <Switch
                  checked={day.open}
                  onChange={(open) => toggleOpen(day, open)}
                  label={`${DAY_NAMES[weekday]} aberto`}
                />
              </div>
            </div>

            {day.open && (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <TextField
                    label="Abre às"
                    type="time"
                    value={day.opensAt ?? ''}
                    onChange={(e) => updateDay(weekday, { opensAt: e.target.value })}
                    error={errorOf('opensAt')}
                  />
                  <TextField
                    label="Fecha às"
                    type="time"
                    value={day.closesAt ?? ''}
                    onChange={(e) => updateDay(weekday, { closesAt: e.target.value })}
                    error={errorOf('closesAt')}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-zinc-100 pt-4">
                  <span className="text-sm font-medium text-zinc-800">Intervalo (ex.: almoço)</span>
                  <Switch
                    checked={hasBreak}
                    onChange={(value) => toggleBreak(day, value)}
                    label={`Intervalo na ${DAY_NAMES[weekday]}`}
                  />
                </div>

                {hasBreak && (
                  <div className="grid grid-cols-2 gap-3">
                    <TextField
                      label="Início"
                      type="time"
                      value={day.breakStartsAt ?? ''}
                      onChange={(e) => updateDay(weekday, { breakStartsAt: e.target.value })}
                      error={errorOf('breakStartsAt')}
                    />
                    <TextField
                      label="Fim"
                      type="time"
                      value={day.breakEndsAt ?? ''}
                      onChange={(e) => updateDay(weekday, { breakEndsAt: e.target.value })}
                      error={errorOf('breakEndsAt')}
                    />
                  </div>
                )}

                {weekday === 1 && (
                  <button
                    type="button"
                    onClick={copyMondayToWeekdays}
                    className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-semibold text-zinc-700 hover:bg-zinc-100"
                  >
                    <Copy className="size-4" aria-hidden />
                    Usar este horário de terça a sexta
                  </button>
                )}
              </div>
            )}
          </section>
        )
      })}

      <div className="pt-3">
        <Button type="submit" loading={submitting}>
          Salvar horários
        </Button>
        <SavedMessage savedAt={savedAt} />
      </div>
    </form>
  )
}

/**
 * What goes to the API: ordered by weekday (so errors like "days.1.opensAt"
 * point to Monday), closed days without hours, empty fields as null.
 */
function toRequest(days: BusinessDay[]): BusinessDay[] {
  const orEmpty = (value: string | null) => value || null

  return [...days]
    .sort((a, b) => a.weekday - b.weekday)
    .map((day) =>
      day.open
        ? {
            ...day,
            opensAt: orEmpty(day.opensAt),
            closesAt: orEmpty(day.closesAt),
            breakStartsAt: orEmpty(day.breakStartsAt),
            breakEndsAt: orEmpty(day.breakEndsAt),
          }
        : { weekday: day.weekday, open: false, opensAt: null, closesAt: null, breakStartsAt: null, breakEndsAt: null },
    )
}
