import { CalendarPlus, Download } from 'lucide-react'
import { useState } from 'react'
import { BottomSheet, SheetOption } from '../components/BottomSheet'
import { apiUrl } from '../lib/api'
import { googleCalendarLink, type CalendarEvent } from '../lib/calendar'
import { joinServiceNames } from '../lib/services'

type AddToCalendarButtonProps = {
  event: CalendarEvent
  /** Link of the .ics file in the API (comes with the booking) */
  calendarPath: string
  className?: string
}

/**
 * "Adicionar à agenda": Google Agenda already filled in, or an .ics file
 * for the other calendars (iPhone, Outlook, Samsung...), with alerts
 * 1 day before and 2 hours before.
 */
export function AddToCalendarButton({ event, calendarPath, className = '' }: AddToCalendarButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex h-10 items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white text-sm font-semibold text-zinc-900 hover:bg-zinc-50 ${className}`}
      >
        <CalendarPlus className="size-4" aria-hidden />
        Adicionar à agenda
      </button>

      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Adicionar à agenda"
        subtitle={`${joinServiceNames(event.serviceNames)} com ${event.professionalName}`}
      >
        <div className="space-y-1">
          <SheetOption
            href={googleCalendarLink(event)}
            external
            onClick={() => setOpen(false)}
            icon={<CalendarPlus className="size-5 text-zinc-700" aria-hidden />}
            label="Google Agenda"
          />
          <SheetOption
            href={apiUrl(calendarPath)}
            external
            onClick={() => setOpen(false)}
            icon={<Download className="size-5 text-zinc-700" aria-hidden />}
            label="Outras agendas"
          />
        </div>
        <p className="mt-3 px-3 text-xs text-zinc-500">
          "Outras agendas" baixa um arquivo com lembretes 1 dia antes e 2 horas antes. No iPhone, ele abre direto no
          Calendário.
        </p>
      </BottomSheet>
    </>
  )
}
