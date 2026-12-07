import { CalendarDays, CheckCircle2, ChevronRight, Circle } from 'lucide-react'
import { Link } from 'react-router'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { formatLongDate } from '../../lib/format'
import { useEstablishment, type Setup } from '../queries'
import { ShareLinkCard } from '../ShareLinkCard'

/** Day's schedule. No bookings exist yet, so for now it shows the setup steps. */
export function AgendaPage() {
  const { data, isPending, error, refetch } = useEstablishment()

  return (
    <>
      <header className="mb-6">
        <p className="text-sm text-zinc-500 first-letter:uppercase">{formatLongDate(new Date())}</p>
        <h1 className="mt-1 text-2xl font-semibold text-zinc-900">Agenda</h1>
      </header>

      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : (
        <div className="space-y-4">
          <FirstSteps setup={data.setup} />

          <section className="flex flex-col items-center rounded-2xl bg-white px-6 py-10 text-center ring-1 ring-zinc-200">
            <CalendarDays className="size-10 text-zinc-300" aria-hidden />
            <p className="mt-3 font-medium text-zinc-900">Nenhum agendamento hoje</p>
            <p className="mt-1 text-sm text-zinc-500">
              Quando seus clientes agendarem, os horários aparecem aqui.
            </p>
          </section>

          <ShareLinkCard slug={data.establishment.slug} name={data.establishment.name} />
        </div>
      )}
    </>
  )
}

function FirstSteps({ setup }: { setup: Setup }) {
  const steps = [
    { done: setup.services > 0, label: 'Cadastre seus serviços', to: '/painel/servicos' },
    { done: setup.professionals > 0, label: 'Cadastre sua equipe', to: '/painel/equipe' },
    { done: setup.businessHours > 0, label: 'Defina o horário de funcionamento', to: '/painel/ajustes/horarios' },
  ]
  const doneCount = steps.filter((s) => s.done).length

  // Everything done: the list is no longer needed
  if (doneCount === steps.length) return null

  return (
    <section className="rounded-2xl bg-white p-5 ring-1 ring-zinc-200">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold text-zinc-900">Primeiros passos</h2>
        <span className="text-sm text-zinc-500">
          {doneCount} de {steps.length}
        </span>
      </div>
      <p className="mt-1 text-sm text-zinc-600">Complete para começar a receber agendamentos.</p>

      <ul className="mt-4 divide-y divide-zinc-100">
        {steps.map((step) => (
          <li key={step.to}>
            <Link to={step.to} className="flex items-center gap-3 py-3">
              {step.done ? (
                <CheckCircle2 className="size-6 shrink-0 text-emerald-600" aria-label="Feito" />
              ) : (
                <Circle className="size-6 shrink-0 text-zinc-300" aria-label="A fazer" />
              )}
              <span className={`flex-1 ${step.done ? 'text-zinc-400 line-through' : 'text-zinc-900'}`}>
                {step.label}
              </span>
              <ChevronRight className="size-5 text-zinc-400" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
