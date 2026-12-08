import { useSyncExternalStore } from 'react'
import { slowRequestStore } from '../lib/api'

/**
 * "Ligando o servidor..." while a request takes long. The free server sleeps
 * when nobody uses it and takes up to ~1 minute to wake up.
 */
export function ServerWakingBanner() {
  const slow = useSyncExternalStore(slowRequestStore.subscribe, slowRequestStore.isSlow)
  if (!slow || !navigator.onLine) return null // offline: the offline bar explains it

  return (
    <div
      role="status"
      className="sticky top-0 z-50 bg-amber-100 px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 text-center text-sm text-amber-900"
    >
      <span className="inline-flex items-center gap-2">
        <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-amber-300 border-t-amber-800" aria-hidden />
        Ligando o servidor... Na primeira vez isso pode levar até 1 minuto.
      </span>
    </div>
  )
}
