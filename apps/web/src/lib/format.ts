/** "80000000" -> "80000-000" while the user types. */
export function formatZipCode(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8)
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits
}

/**
 * Keeps a link (slug) valid while the user types:
 * "Barbearia do Zé" -> "barbearia-do-ze"
 */
export function formatSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-/, '')
    .slice(0, 50)
}

/** Today's date, e.g. "segunda-feira, 30 de novembro" */
export function formatLongDate(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(date)
}

export const BRAZILIAN_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]

const priceFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 4500 (cents) -> "R$ 45,00" */
export function formatPrice(cents: number): string {
  return priceFormatter.format(cents / 100)
}

/**
 * Price field that fills from the right, like a card machine:
 * typing 4, 5, 0, 0 shows "R$ 45,00". Returns the value in cents.
 */
export function parsePriceInput(value: string): number {
  const digits = value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 7) // up to R$ 99.999,99
  return digits ? Number(digits) : 0
}

/** 30 -> "30 min", 60 -> "1h", 90 -> "1h 30min" */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}min`
}
