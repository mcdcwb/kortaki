import { useSyncExternalStore } from 'react'
import { slowRequestStore } from '../lib/api'
import { useSplashState } from '../lib/splash'

/**
 * "Ligando o servidor..." while a request takes long. The free server sleeps
 * when nobody uses it and takes up to ~1 minute to wake up.
 */
export function ServerWakingBanner() {
  const slow = useSyncExternalStore(slowRequestStore.subscribe, slowRequestStore.isSlow)
  const splash = useSplashState()
  if (!slow || !navigator.onLine) return null // offline: the offline bar explains it
  if (splash.active) return null // the opening screen says "Preparando tudo..." instead

  return (
    <div
      role="status"
      className="sticky top-0 z-50 bg-warn-soft px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 text-center text-sm text-warn"
    >
      <span className="inline-flex items-center gap-2">
        <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-warn-line border-t-amber-800" aria-hidden />
        Ligando o servidor... Na primeira vez isso pode levar até 1 minuto.
      </span>
    </div>
  )
}
