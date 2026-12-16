import { Check, ChevronRight, Monitor, Moon, Sun, SunMoon, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { THEME_OPTIONS, themeLabel, useTheme, type ThemeChoice } from '../lib/theme'
import { BottomSheet } from './BottomSheet'

const ICONS: Record<ThemeChoice, LucideIcon> = { system: Monitor, light: Sun, dark: Moon }

/** The three options; the chosen one has a check. Applies on the spot. */
function ThemeOptions({ onChosen }: { onChosen?: () => void }) {
  const { choice, setChoice } = useTheme()
  return (
    <div role="radiogroup" aria-label="Aparência">
      {THEME_OPTIONS.map(({ value, label }) => {
        const Icon = ICONS[value]
        const selected = choice === value
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => {
              setChoice(value)
              onChosen?.()
            }}
            className="flex w-full items-center gap-4 rounded-2xl px-3 py-3 text-left font-medium text-ink hover:bg-soft active:bg-muted"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="flex-1">
              {label}
              {value === 'system' && <span className="block text-sm font-normal text-ink-faint">Segue o tema do dispositivo</span>}
            </span>
            {selected && <Check className="size-5 text-ink" aria-hidden />}
          </button>
        )
      })}
    </div>
  )
}

/** "Aparência" line (client's Perfil, owner's Ajustes): opens the three options. */
export function AppearanceRow({ className = '' }: { className?: string }) {
  const { choice } = useTheme()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex w-full items-center gap-4 rounded-2xl bg-card px-5 py-4 text-left font-medium text-ink ring-1 ring-line hover:bg-soft ${className}`}
      >
        <SunMoon className="size-6 text-ink-faint" aria-hidden />
        <span className="flex-1">Aparência</span>
        <span className="text-sm font-normal text-ink-faint">{themeLabel(choice)}</span>
        <ChevronRight className="size-5 text-ink-subtle" aria-hidden />
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Aparência">
        <ThemeOptions onChosen={() => setOpen(false)} />
      </BottomSheet>
    </>
  )
}

/** Discreet sun/moon at the top of "Entrar" (visitors): a small menu with the three options. */
export function ThemeMenuButton() {
  const { theme } = useTheme()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // Closes when tapping outside or pressing Esc
  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const Icon = theme === 'dark' ? Moon : Sun
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="Aparência"
        className="flex size-10 items-center justify-center rounded-full text-ink-faint hover:bg-muted hover:text-ink"
      >
        <Icon className="size-5" aria-hidden />
      </button>
      {open && (
        <div className="absolute top-full right-0 z-20 mt-1 w-60 rounded-2xl bg-card p-1 shadow-lg ring-1 ring-line">
          <ThemeOptions onChosen={() => setOpen(false)} />
        </div>
      )}
    </div>
  )
}
