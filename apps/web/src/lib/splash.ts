// The app's own opening screen: shown right after the phone's (Android) splash
// while the first data loads. Pure rules here; the screen is components/SplashScreen.tsx.

import { useSyncExternalStore } from 'react'

/** Loaded faster than this: the screen isn't shown (it would just blink). */
export const SPLASH_DELAY_MS = 500
/** Still loading after this (server waking up): "Preparando tudo..." */
export const SLOW_HINT_MS = 5000
/** Length of the fade out */
export const SPLASH_FADE_MS = 300

export type SplashView = {
  /** The dark background covers the page */
  background: boolean
  /** Logo, name and the small spinner */
  content: boolean
  /** "Preparando tudo, isso pode levar alguns segundos..." */
  slowHint: boolean
}

/**
 * What the screen shows `elapsedMs` after the app opened, while still loading.
 * Installed app: the phone's splash has the same dark background, so it stays from
 * the start (no dark → light → dark blink); only logo and name wait for the delay.
 * In the browser there is no phone splash: nothing at all before the delay.
 */
export function splashView(elapsedMs: number, installed: boolean): SplashView {
  const late = elapsedMs >= SPLASH_DELAY_MS
  return { background: installed || late, content: late, slowHint: elapsedMs >= SLOW_HINT_MS }
}

// ─── Last business opened (to show its logo and name at once) ───

export const LAST_ESTABLISHMENT_KEY = 'kortaki.lastEstablishment'

/** Only public data: the same name and logo anyone sees on the business's page. */
export type SplashEstablishment = { slug: string; name: string; logoUrl: string | null }

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

const browserStorage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** A logo address the screen may load: https, or a file of the app itself ("/demo/..."). */
const safeLogo = (url: unknown): string | null =>
  typeof url === 'string' && (url.startsWith('https://') || /^\/(?!\/)/.test(url)) ? url : null

export function rememberEstablishment(establishment: SplashEstablishment, storage = browserStorage()) {
  try {
    storage?.setItem(
      LAST_ESTABLISHMENT_KEY,
      JSON.stringify({ slug: establishment.slug, name: establishment.name, logoUrl: safeLogo(establishment.logoUrl) }),
    )
  } catch {
    // No storage (private mode, full): the screen shows the Kortakí logo instead
  }
}

/** The saved business, only if it is the one being opened. */
export function rememberedEstablishment(slug: string, storage = browserStorage()): SplashEstablishment | null {
  try {
    const saved = JSON.parse(storage?.getItem(LAST_ESTABLISHMENT_KEY) ?? 'null') as Partial<SplashEstablishment> | null
    if (!saved || typeof saved.name !== 'string' || !saved.name.trim() || saved.slug !== slug) return null
    return { slug, name: saved.name, logoUrl: safeLogo(saved.logoUrl) }
  } catch {
    return null
  }
}

// ─── Shared state ────────────────────────────────────────

type SplashState = {
  /** The screen is still up (hides the "Ligando o servidor..." bar meanwhile) */
  active: boolean
  /** Opening a business's page: its logo and name. null = Kortakí */
  establishment: SplashEstablishment | null
}

let state: SplashState = { active: true, establishment: null }
const listeners = new Set<() => void>()

function update(changes: Partial<SplashState>) {
  state = { ...state, ...changes }
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const splashStore = {
  subscribe,
  get: () => state,
  /** The screen went away: it doesn't come back until the app is opened again */
  finish: () => update({ active: false }),
  showEstablishment: (establishment: SplashEstablishment | null) => {
    if (state.active) update({ establishment })
  },
}

export function useSplashState() {
  return useSyncExternalStore(splashStore.subscribe, splashStore.get, splashStore.get)
}

/** Opened as an installed app (Android, or "Adicionar à Tela de Início" on iPhone). */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || Boolean(window.matchMedia?.('(display-mode: standalone)').matches)
}
