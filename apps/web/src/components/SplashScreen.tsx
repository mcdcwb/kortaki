import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import {
  isInstalledApp,
  splashStore,
  splashView,
  SPLASH_FADE_MS,
  useSplashState,
  type SplashEstablishment,
} from '../lib/splash'
import { reapplyTheme, SPLASH_COLOR } from '../lib/theme'

const CHECK_EVERY_MS = 100
/** Nothing loading for this many checks in a row: the page is ready */
const READY_CHECKS = 2

/**
 * The app's opening screen, on top of everything while the first data loads
 * (login and the page's data). Shown once per opening; it fades out when ready.
 * The background is the same dark color as the phone's splash (manifest).
 */
export function SplashScreen() {
  const { loading: authLoading } = useAuth()
  const queryClient = useQueryClient()
  const { active, establishment } = useSplashState()
  const [installed] = useState(isInstalledApp)
  // Counted from when the app starts loading its data (not from downloading the app
  // itself), so data that arrives within the delay never shows the screen
  const [startedAt] = useState(() => performance.now())
  const [elapsed, setElapsed] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const authLoadingRef = useRef(authLoading)
  authLoadingRef.current = authLoading

  // Checks whether the first data arrived
  useEffect(() => {
    if (!active || leaving) return
    let readyChecks = 0
    const timer = setInterval(() => {
      const now = performance.now() - startedAt
      setElapsed(now)
      // Only data that hasn't arrived yet counts (a reload in the background doesn't)
      const loading =
        authLoadingRef.current || queryClient.isFetching({ predicate: (q) => q.state.status === 'pending' }) > 0
      readyChecks = loading ? 0 : readyChecks + 1
      if (readyChecks < READY_CHECKS) return
      clearInterval(timer)
      // Never shown (loaded fast): just go. Shown: fade out
      if (splashView(now, installed).background) setLeaving(true)
      else finishSplash()
    }, CHECK_EVERY_MS)
    return () => clearInterval(timer)
  }, [active, leaving, installed, queryClient, startedAt])

  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(finishSplash, SPLASH_FADE_MS)
    return () => clearTimeout(timer)
  }, [leaving])

  const view = splashView(elapsed, installed)

  // Phone's top bar in the same dark color while the screen is up
  useEffect(() => {
    if (active && view.background) {
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', SPLASH_COLOR)
    }
  }, [active, view.background])

  if (!active || !view.background) return null

  const name = establishment?.name ?? 'Kortakí'
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-splash px-8 text-on-splash transition-opacity duration-300 motion-reduce:transition-none ${
        leaving ? 'opacity-0' : 'opacity-100'
      } ${installed ? '' : 'animate-splash-in'}`}
    >
      <div
        className={`flex max-w-full flex-col items-center transition-opacity duration-300 motion-reduce:transition-none ${
          view.content ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <SplashMark establishment={establishment} />
        <p className="mt-5 line-clamp-2 max-w-full text-center text-xl font-semibold break-words">{name}</p>
        <span
          className="mt-6 size-5 animate-spin rounded-full border-2 border-on-splash/20 border-t-on-splash/80 motion-reduce:animate-none"
          aria-hidden
        />
        <span className="sr-only">Carregando...</span>
      </div>
      {view.slowHint && (
        <p className="absolute inset-x-8 bottom-[calc(3rem+env(safe-area-inset-bottom))] text-center text-sm text-on-splash/70">
          Preparando tudo, isso pode levar alguns segundos...
        </p>
      )}
    </div>
  )
}

function finishSplash() {
  splashStore.finish()
  document.documentElement.classList.remove('splash-boot') // dark background from index.html
  reapplyTheme() // phone's top bar back to the page's color
}

/** The business's logo, its initial in the style of the app icon, or the Kortakí "K". */
function SplashMark({ establishment }: { establishment: SplashEstablishment | null }) {
  const [broken, setBroken] = useState<string | null>(null)
  const box = 'size-24 rounded-[22%] ring-1 ring-on-splash/15'

  if (!establishment) return <img src="/favicon.svg" alt="" className={box} />

  const logo = establishment.logoUrl
  if (logo && broken !== logo) {
    return <img src={logo} alt="" className={`${box} object-cover`} onError={() => setBroken(logo)} />
  }
  return (
    <div className={`${box} flex items-center justify-center bg-splash text-5xl font-bold`} aria-hidden>
      {establishment.name.charAt(0).toUpperCase()}
    </div>
  )
}
