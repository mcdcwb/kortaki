import { useSyncExternalStore } from 'react'

// Light/dark mode. The choice is saved on the device ("kortaki.theme"):
// "light", "dark" or nothing = "Automático" (follows the phone).
// index.html applies the same rules before the first paint, so the app
// never flashes white before turning dark.

export type ThemeChoice = 'system' | 'light' | 'dark'

export const THEME_KEY = 'kortaki.theme'
/** Phone's top bar (theme-color) in each theme */
export const THEME_BAR_COLOR = { light: '#ffffff', dark: '#141416' } as const
/** Opening screen and the phone's splash (manifest background_color): the same in both themes */
export const SPLASH_COLOR = '#141416'

export const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Automático' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
]

export const themeLabel = (choice: ThemeChoice) => THEME_OPTIONS.find((o) => o.value === choice)!.label

const darkQuery = () =>
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null

export function readThemeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}

/** The theme actually shown: "Automático" becomes the phone's. */
export function resolveTheme(choice: ThemeChoice, phoneIsDark: boolean): 'light' | 'dark' {
  if (choice === 'system') return phoneIsDark ? 'dark' : 'light'
  return choice
}

/** Puts the theme on the page: class on <html>, color-scheme (native fields) and the phone's top bar. */
export function applyTheme(theme: 'light' | 'dark', doc: Document = document) {
  const root = doc.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_BAR_COLOR[theme])
  doc.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme)
}

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

function currentTheme() {
  return resolveTheme(readThemeChoice(), Boolean(darkQuery()?.matches))
}

/** Puts the current theme back (e.g. the top bar color after the opening screen). */
export function reapplyTheme() {
  applyTheme(currentTheme())
}

/** Saves the choice and applies it right away (no reload). */
export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, choice)
  } catch {
    // Private mode without storage: it still applies until the app is closed
  }
  applyTheme(choice === 'system' ? currentTheme() : choice)
  notify()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // "Automático": follows the phone when it switches while the app is open
  const query = darkQuery()
  const onPhoneChange = () => {
    if (readThemeChoice() === 'system') applyTheme(currentTheme())
    listener()
  }
  query?.addEventListener('change', onPhoneChange)
  // Another tab changed it
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_KEY) return
    applyTheme(currentTheme())
    listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    query?.removeEventListener('change', onPhoneChange)
    window.removeEventListener('storage', onStorage)
  }
}

/** Keeps the page in step with the phone ("Automático") and other tabs, for the whole session. */
export function startThemeSync() {
  applyTheme(currentTheme())
  return subscribe(() => {})
}

/** The saved choice ("Automático", "Claro" or "Escuro") and the theme shown. */
export function useTheme() {
  const choice = useSyncExternalStore(subscribe, readThemeChoice, () => 'system' as ThemeChoice)
  const theme = useSyncExternalStore(subscribe, currentTheme, () => 'light' as const)
  return { choice, theme, setChoice: setThemeChoice }
}
