import { Star } from 'lucide-react'

/** Filled stars for a 1–5 rating (read only). */
export function Stars({ rating, size = 'size-4' }: { rating: number; size?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${rating} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${size} ${n <= Math.round(rating) ? 'fill-amber-400 text-amber-400' : 'fill-zinc-200 text-zinc-200'}`}
          aria-hidden
        />
      ))}
    </span>
  )
}

const LABELS = ['', 'Muito ruim', 'Ruim', 'Regular', 'Bom', 'Excelente']

/** Five big stars to tap (choose the rating). */
export function StarsInput({ value, onChange }: { value: number; onChange: (rating: number) => void }) {
  return (
    <div>
      <div className="flex justify-center gap-1" role="radiogroup" aria-label="Nota">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} ${n === 1 ? 'estrela' : 'estrelas'} (${LABELS[n]})`}
            onClick={() => onChange(n)}
            className="rounded-lg p-1.5 active:scale-95"
          >
            <Star
              className={`size-9 transition-colors ${n <= value ? 'fill-amber-400 text-amber-400' : 'fill-white text-zinc-300'}`}
              aria-hidden
            />
          </button>
        ))}
      </div>
      <p className="mt-1 h-5 text-center text-sm font-medium text-zinc-600">{LABELS[value]}</p>
    </div>
  )
}

/** "4,8" */
export function formatRating(average: number): string {
  return average.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

/** "1 avaliação" / "23 avaliações" */
export function reviewCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'avaliação' : 'avaliações'}`
}
