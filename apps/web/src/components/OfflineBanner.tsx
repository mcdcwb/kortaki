import { WifiOff } from 'lucide-react'
import { useSyncExternalStore } from 'react'

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

/** True while the phone has no internet. */
function useIsOffline() {
  return useSyncExternalStore(subscribe, () => !navigator.onLine)
}

/** Bar at the top of the screen while the phone is offline (pushes the page down, doesn't cover it). */
export function OfflineBanner() {
  const offline = useIsOffline()
  if (!offline) return null

  return (
    <div
      role="status"
      className="sticky top-0 z-50 bg-accent px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 text-center text-sm text-on-accent"
    >
      <span className="inline-flex items-center gap-2">
        <WifiOff className="size-4 shrink-0" aria-hidden />
        Você está sem internet. Quando a conexão voltar, tudo atualiza sozinho.
      </span>
    </div>
  )
}
