import { Check } from 'lucide-react'
import { BottomSheet } from '../components/BottomSheet'

export type Option<T> = { value: T; label: string; disabled?: boolean; hint?: string }

type OptionSheetProps<T> = {
  open: boolean
  onClose: () => void
  title: string
  options: Option<T>[]
  selected: T
  onSelect: (value: T) => void
}

/** A filter's choices in the bottom sheet. Choosing closes it. */
export function OptionSheet<T>({ open, onClose, title, options, selected, onSelect }: OptionSheetProps<T>) {
  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      <ul role="radiogroup" aria-label={title} className="-mx-2">
        {options.map((option) => {
          const checked = option.value === selected
          return (
            <li key={String(option.value)}>
              <button
                type="button"
                role="radio"
                aria-checked={checked}
                disabled={option.disabled}
                onClick={() => {
                  onSelect(option.value)
                  onClose()
                }}
                className="flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-3.5 text-left hover:bg-soft active:bg-muted disabled:opacity-50 disabled:hover:bg-transparent"
              >
                <span>
                  <span className={`block ${checked ? 'font-semibold text-ink' : 'font-medium text-ink-soft'}`}>
                    {option.label}
                  </span>
                  {option.hint && <span className="mt-0.5 block text-sm text-ink-faint">{option.hint}</span>}
                </span>
                {checked && <Check className="size-5 shrink-0 text-ink" aria-hidden />}
              </button>
            </li>
          )
        })}
      </ul>
    </BottomSheet>
  )
}
