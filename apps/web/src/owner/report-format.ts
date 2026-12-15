// Texts of the "Resumo" screen (kept apart from the screen so they can be tested).

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** "+12% em relação à semana passada", "Igual a ontem"... */
export function changeText(percent: number | null, comparison: string): string {
  if (percent === null) return 'Sem dados no período anterior'
  if (percent === 0) return `Sem mudança ${comparison}`
  return `${percent > 0 ? '+' : '−'}${Math.abs(percent).toLocaleString('pt-BR')}% ${comparison}`
}

/**
 * Whether the change is good news. Up is good for revenue and attendances;
 * for cancellations and no-shows, down is good.
 */
export function changeTone(percent: number | null, lowerIsBetter = false): 'good' | 'bad' | 'neutral' {
  if (percent === null || percent === 0) return 'neutral'
  return percent > 0 !== lowerIsBetter ? 'good' : 'bad'
}

/** "2026-12-16" -> "16/12"; "2026-12" -> "dez/26" */
export function pointLabel(date: string): string {
  if (date.length === 7) return `${MONTHS[Number(date.slice(5, 7)) - 1]}/${date.slice(2, 4)}`
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`
}

/** "01/12/2026 a 31/12/2026" (one date when it's a single day) */
export function rangeLabel(from: string, to: string): string {
  const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
  return from === to ? br(from) : `${br(from)} a ${br(to)}`
}

/** Short money for the chart's axis: "R$ 850", "R$ 1,2 mil" */
export function shortMoney(cents: number): string {
  const reais = cents / 100
  if (reais >= 1000) return `R$ ${(reais / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
  return `R$ ${Math.round(reais).toLocaleString('pt-BR')}`
}

/** Round number at or above the max, for the chart's top line. */
export function niceMax(value: number): number {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= value)!
  return step * power
}
