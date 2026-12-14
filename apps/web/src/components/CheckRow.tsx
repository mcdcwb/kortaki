import { Check } from 'lucide-react'
import type { ReactNode } from 'react'

type CheckRowProps = {
  checked: boolean
  onChange: () => void
  label: ReactNode
  /** Smaller grey line under the label */
  detail?: ReactNode
}

/** A line with a check box, for lists inside a card (use inside a <li>). */
export function CheckRow({ checked, onChange, label, detail }: CheckRowProps) {
  return (
    <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-zinc-50">
      <input type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        className={`flex size-6 shrink-0 items-center justify-center rounded-md border-2 transition peer-focus-visible:ring-2 peer-focus-visible:ring-zinc-400 ${
          checked ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-300 bg-white'
        }`}
        aria-hidden
      >
        {checked && <Check className="size-4" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-zinc-900">{label}</span>
        {detail && <span className="block text-sm text-zinc-500">{detail}</span>}
      </span>
    </label>
  )
}
