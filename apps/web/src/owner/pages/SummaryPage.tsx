import { CalendarClock, TrendingDown, TrendingUp } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { formatPrice } from '../../lib/format'
import { useReport, type Report, type ReportPeriodKey, type ReportQuery, type ReportTotals } from '../queries'
import { changeText, changeTone, niceMax, pointLabel, rangeLabel, shortMoney } from '../report-format'

// "Resumo": the business's results in a period. Every number comes from the
// API (routes/owner/reports.ts); this screen only shows them.

const PERIODS: { key: ReportPeriodKey; label: string }[] = [
  { key: 'today', label: 'Hoje' },
  { key: 'week', label: 'Esta semana' },
  { key: 'month', label: 'Este mês' },
  { key: 'last-month', label: 'Mês passado' },
  { key: 'custom', label: 'Personalizado' },
]

// Chart colors: categorical slots 1 and 2 of the data-viz palette (validated as a pair)
const SERVICES_COLOR = '#257de0'
const PLANS_COLOR = '#f47230'

/** Today in São Paulo, "2026-12-16" (only to fill the custom dates at first). */
function todayInBrazil() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

export function SummaryPage() {
  const [period, setPeriod] = useState<ReportPeriodKey>('month')
  const today = todayInBrazil()
  const [custom, setCustom] = useState({ from: `${today.slice(0, 7)}-01`, to: today })
  const customValid = Boolean(custom.from && custom.to && custom.from <= custom.to)

  const query: ReportQuery = period === 'custom' ? { period, ...custom } : { period }
  const { data, isPending, error, refetch, isFetching } = useReport(query, period !== 'custom' || customValid)

  return (
    <>
      <PageHeader
        title="Resumo"
        subtitle={data ? rangeLabel(data.period.from, data.period.to) : 'Resultados do seu negócio'}
      />

      {/* Period filter: one row that scrolls sideways on small phones */}
      <div role="group" aria-label="Período" className="-mx-5 mb-4 flex gap-2 overflow-x-auto px-5 pb-1">
        {PERIODS.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={period === p.key}
            onClick={() => setPeriod(p.key)}
            className={`h-9 shrink-0 rounded-full px-4 text-sm font-medium ring-1 ${
              period === p.key ? 'bg-zinc-900 text-white ring-zinc-900' : 'bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {period === 'custom' && (
        <div className="mb-4 grid grid-cols-2 gap-3 rounded-2xl bg-white p-4 ring-1 ring-zinc-200">
          <DateInput label="De" value={custom.from} onChange={(from) => setCustom((c) => ({ ...c, from }))} />
          <DateInput label="Até" value={custom.to} onChange={(to) => setCustom((c) => ({ ...c, to }))} />
          {!customValid && (
            <p role="alert" className="col-span-2 text-sm text-red-600">
              Escolha a data inicial antes da final.
            </p>
          )}
        </div>
      )}

      {isPending ? (
        period === 'custom' && !customValid ? null : <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : (
        <div className={`space-y-6 transition-opacity ${isFetching ? 'opacity-60' : ''}`} aria-busy={isFetching}>
          <Cards data={data} />
          <RevenueChart chart={data.chart} />
          <ServicesList services={data.services} />
          <ProfessionalsList professionals={data.professionals} />
          <Busiest busiest={data.busiest} />
        </div>
      )}
    </>
  )
}

function DateInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-sm font-medium text-zinc-700">
      {label}
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 text-base text-zinc-900"
      />
    </label>
  )
}

// ─── Cards ───────────────────────────────────────────────

function Cards({ data }: { data: Report }) {
  const { totals, changes, period, forecast } = data
  const change = (key: keyof ReportTotals, lowerIsBetter = false) => ({
    percent: changes[key],
    comparison: period.comparison,
    lowerIsBetter,
  })

  return (
    <section aria-label="Números do período" className="grid grid-cols-2 gap-3">
      <Card
        wide
        label="Faturamento total"
        value={formatPrice(totals.totalCents)}
        hint="Serviços avulsos atendidos + planos pagos"
        change={change('totalCents')}
      />
      <Card label="Serviços avulsos" value={formatPrice(totals.servicesCents)} change={change('servicesCents')} />
      <Card label="Planos" value={formatPrice(totals.plansCents)} change={change('plansCents')} />
      <Card label="Atendimentos realizados" value={String(totals.attended)} change={change('attended')} />
      <Card
        label="Ticket médio"
        value={totals.averageTicketCents === null ? '—' : formatPrice(totals.averageTicketCents)}
        hint={`${totals.paidAttended} atendimentos pagos no local`}
        change={change('averageTicketCents')}
      />
      <Card label="Cancelamentos" value={String(totals.cancelled)} change={change('cancelled', true)} />
      <Card label="Não compareceu" value={String(totals.noShows)} change={change('noShows', true)} />
      {forecast && (
        <div className="col-span-2 flex items-start gap-3 rounded-2xl bg-zinc-100 p-4">
          <CalendarClock className="mt-0.5 size-5 shrink-0 text-zinc-500" aria-hidden />
          <div>
            <p className="text-sm text-zinc-600">Previsto</p>
            <p className="text-xl font-semibold text-zinc-900">{formatPrice(forecast.servicesCents)}</p>
            <p className="text-sm text-zinc-600">
              {forecast.appointments === 1 ? '1 agendamento' : `${forecast.appointments} agendamentos`} ainda por
              acontecer neste período. Não entra no faturamento.
            </p>
          </div>
        </div>
      )}
    </section>
  )
}

type CardProps = {
  label: string
  value: string
  hint?: string
  wide?: boolean
  change: { percent: number | null; comparison: string; lowerIsBetter: boolean }
}

function Card({ label, value, hint, wide, change }: CardProps) {
  const tone = changeTone(change.percent, change.lowerIsBetter)
  const Icon = change.percent !== null && change.percent < 0 ? TrendingDown : TrendingUp
  return (
    <div className={`rounded-2xl bg-white p-4 ring-1 ring-zinc-200 ${wide ? 'col-span-2' : ''}`}>
      <p className="text-sm text-zinc-600">{label}</p>
      <p className={`mt-1 font-semibold text-zinc-900 ${wide ? 'text-3xl' : 'text-xl'}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}
      <p
        className={`mt-2 flex items-start gap-1 text-xs ${
          tone === 'good' ? 'text-emerald-700' : tone === 'bad' ? 'text-red-600' : 'text-zinc-500'
        }`}
      >
        {tone !== 'neutral' && <Icon className="mt-px size-3.5 shrink-0" aria-hidden />}
        {changeText(change.percent, change.comparison)}
      </p>
    </div>
  )
}

// ─── Revenue chart ───────────────────────────────────────

const CHART_HEIGHT = 160
const GAP = 2 // surface gap between the two stacked parts

/** Rectangle with only the top corners rounded (the end of the bar). */
function topRounded(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h, w / 2)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

function RevenueChart({ chart }: { chart: Report['chart'] }) {
  const [selected, setSelected] = useState<number | null>(null)
  const points = chart.points
  if (points.length === 0) return null

  const max = niceMax(Math.max(...points.map((p) => p.totalCents)))
  const slot = 24
  const width = points.length * slot
  const barWidth = Math.max(4, Math.min(18, slot - 6))
  const y = (cents: number) => (cents / max) * CHART_HEIGHT
  const active = selected !== null ? points[selected] : null
  // A few labels under the bars, never colliding: first, last and some in between
  const every = Math.ceil(points.length / 6)
  const labeled = new Set(points.map((_, i) => i).filter((i) => i % every === 0))
  const last = points.length - 1
  if (last - Math.floor(last / every) * every >= every / 2) labeled.add(last)

  return (
    <Section title="Faturamento no período" subtitle={chart.groupBy === 'month' ? 'Por mês' : 'Por dia'}>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
        <Legend color={SERVICES_COLOR} label="Serviços avulsos" />
        <Legend color={PLANS_COLOR} label="Planos" />
      </div>

      {/* Readout of the touched bar (the tooltip, made for the finger) */}
      <p className="mb-2 min-h-10 text-sm text-zinc-700" aria-live="polite">
        {active ? (
          <>
            <span className="font-semibold text-zinc-900">
              {pointLabel(active.date)} · {formatPrice(active.totalCents)}
            </span>
            <br />
            Serviços {formatPrice(active.servicesCents)} · Planos {formatPrice(active.plansCents)}
          </>
        ) : (
          <span className="text-zinc-500">Toque numa barra para ver o valor.</span>
        )}
      </p>

      <div className="flex gap-2">
        {/* Axis: zero, half and the top, recessive */}
        <div className="flex w-14 shrink-0 flex-col justify-between text-right text-[11px] text-zinc-500" style={{ height: CHART_HEIGHT }}>
          <span>{shortMoney(max)}</span>
          <span>{shortMoney(max / 2)}</span>
          <span>R$ 0</span>
        </div>
        <div className="min-w-0 flex-1">
          <svg
            viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
            preserveAspectRatio="none"
            className="block w-full"
            style={{ height: CHART_HEIGHT }}
            role="img"
            aria-label="Gráfico de faturamento no período (veja a tabela abaixo)"
            onPointerLeave={() => setSelected(null)}
          >
            {[0, 0.5, 1].map((f) => (
              <line key={f} x1={0} x2={width} y1={CHART_HEIGHT * f} y2={CHART_HEIGHT * f} stroke="#e4e4e7" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {points.map((p, i) => {
              const x = i * slot + (slot - barWidth) / 2
              const hServices = y(p.servicesCents)
              const hPlans = y(p.plansCents)
              const gap = hServices > 0 && hPlans > 0 ? GAP : 0
              const top = CHART_HEIGHT - hServices - gap - hPlans
              const dim = selected !== null && selected !== i
              return (
                <g key={p.date} opacity={dim ? 0.45 : 1}>
                  {hServices > 0 && (
                    <path
                      d={
                        hPlans > 0
                          ? `M${x},${CHART_HEIGHT}V${CHART_HEIGHT - hServices}H${x + barWidth}V${CHART_HEIGHT}Z`
                          : topRounded(x, CHART_HEIGHT - hServices, barWidth, hServices, 4)
                      }
                      fill={SERVICES_COLOR}
                    />
                  )}
                  {hPlans > 0 && <path d={topRounded(x, top, barWidth, hPlans, 4)} fill={PLANS_COLOR} />}
                  {/* Hit area: the whole column, bigger than the bar */}
                  <rect
                    x={i * slot}
                    y={0}
                    width={slot}
                    height={CHART_HEIGHT}
                    fill="transparent"
                    onPointerEnter={() => setSelected(i)}
                    onClick={() => setSelected(i)}
                  />
                </g>
              )
            })}
          </svg>
          <div className="relative mt-1 h-4 text-[11px] text-zinc-500">
            {points.map((p, i) =>
              labeled.has(i) ? (
                <span
                  key={p.date}
                  className="absolute -translate-x-1/2 whitespace-nowrap"
                  style={{ left: `${((i + 0.5) / points.length) * 100}%` }}
                >
                  {pointLabel(p.date)}
                </span>
              ) : null,
            )}
          </div>
        </div>
      </div>

      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-medium text-zinc-700">Ver em tabela</summary>
        <table className="mt-2 w-full text-left">
          <thead className="text-xs text-zinc-500">
            <tr>
              <th className="py-1 font-medium">{chart.groupBy === 'month' ? 'Mês' : 'Dia'}</th>
              <th className="py-1 text-right font-medium">Serviços</th>
              <th className="py-1 text-right font-medium">Planos</th>
              <th className="py-1 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 text-zinc-800 tabular-nums">
            {points.map((p) => (
              <tr key={p.date}>
                <td className="py-1">{pointLabel(p.date)}</td>
                <td className="py-1 text-right">{formatPrice(p.servicesCents)}</td>
                <td className="py-1 text-right">{formatPrice(p.plansCents)}</td>
                <td className="py-1 text-right font-medium">{formatPrice(p.totalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Section>
  )
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2.5 rounded-sm" style={{ background: color }} aria-hidden />
      {label}
    </span>
  )
}

// ─── Lists ───────────────────────────────────────────────

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-4 ring-1 ring-zinc-200">
      <h2 className="font-semibold text-zinc-900">{title}</h2>
      {subtitle && <p className="text-sm text-zinc-500">{subtitle}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

/** A line of a ranking: name, a thin bar for the size, and the numbers. */
function BarRow({ name, share, right, detail }: { name: string; share: number; right: string; detail?: string }) {
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-medium text-zinc-900">{name}</span>
        <span className="shrink-0 tabular-nums text-zinc-900">{right}</span>
      </div>
      {detail && <p className="text-xs text-zinc-500">{detail}</p>}
      <div className="mt-1 h-1.5 rounded-full bg-zinc-100">
        <div className="h-full rounded-full" style={{ width: `${Math.max(2, share * 100)}%`, background: SERVICES_COLOR }} />
      </div>
    </li>
  )
}

const Empty = ({ children }: { children: ReactNode }) => <p className="text-sm text-zinc-500">{children}</p>

function ServicesList({ services }: { services: Report['services'] }) {
  const max = Math.max(1, ...services.map((s) => s.count))
  return (
    <Section title="Serviços mais feitos" subtitle="Cada serviço conta separado, mesmo no mesmo agendamento">
      {services.length === 0 ? (
        <Empty>Nenhum atendimento no período.</Empty>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {services.map((s) => (
            <BarRow
              key={s.id}
              name={s.name}
              share={s.count / max}
              right={`${s.count}× · ${formatPrice(s.revenueCents)}`}
              detail={s.coveredByPlan ? `${s.coveredByPlan} pelo plano (R$ 0,00)` : undefined}
            />
          ))}
        </ul>
      )}
    </Section>
  )
}

function ProfessionalsList({ professionals }: { professionals: Report['professionals'] }) {
  const max = Math.max(1, ...professionals.map((p) => p.revenueCents))
  return (
    <Section title="Resultado por profissional" subtitle="Serviços avulsos (os planos são do estabelecimento)">
      {professionals.length === 0 ? (
        <Empty>Nenhum profissional ativo.</Empty>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {professionals.map((p) => (
            <BarRow
              key={p.id}
              name={p.name}
              share={p.revenueCents / max}
              right={formatPrice(p.revenueCents)}
              detail={p.attended === 1 ? '1 atendimento' : `${p.attended} atendimentos`}
            />
          ))}
        </ul>
      )}
    </Section>
  )
}

function Busiest({ busiest }: { busiest: Report['busiest'] }) {
  const maxDay = Math.max(1, ...busiest.byWeekday.map((d) => d.attended))
  const maxHour = Math.max(1, ...busiest.byHour.map((h) => h.attended))
  const count = (n: number) => (n === 1 ? '1 atendimento' : `${n} atendimentos`)
  return (
    <Section title="Movimento" subtitle="Atendimentos por dia da semana e por horário de início">
      {busiest.byHour.length === 0 ? (
        <Empty>Nenhum atendimento no período.</Empty>
      ) : (
        <div className="space-y-5">
          <ul className="divide-y divide-zinc-100" aria-label="Por dia da semana">
            {busiest.byWeekday.map((d) => (
              <BarRow key={d.weekday} name={d.label} share={d.attended / maxDay} right={count(d.attended)} />
            ))}
          </ul>
          <ul className="divide-y divide-zinc-100" aria-label="Por horário">
            {busiest.byHour.map((h) => (
              <BarRow
                key={h.hour}
                name={`${String(h.hour).padStart(2, '0')}h`}
                share={h.attended / maxHour}
                right={count(h.attended)}
              />
            ))}
          </ul>
        </div>
      )}
    </Section>
  )
}
