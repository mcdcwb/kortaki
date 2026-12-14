import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

/** How often an open app asks the server if there is a new version. */
const CHECK_EVERY_MS = 60 * 60 * 1000

/**
 * Small bar at the bottom when a new version of the app was published.
 * "Atualizar" switches to the new version and reloads the page.
 * Only works in the build (npm run build / preview), not in "npm run dev".
 */
export function UpdateBanner() {
  const [updating, setUpdating] = useState(false)
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>()
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      setRegistration(reg)
    },
  })

  // The browser only looks for a new version when a page opens. An app left
  // open on the phone also checks every hour and when it comes back to the screen.
  useEffect(() => {
    if (!registration) return

    function check() {
      if (registration?.installing || !navigator.onLine) return
      registration?.update().catch(() => {})
    }
    function onVisible() {
      if (document.visibilityState === 'visible') check()
    }

    const timer = setInterval(check, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [registration])

  if (!needRefresh) return null

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-[calc(var(--bottom-nav-height)+0.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex w-[calc(100%-2.5rem)] max-w-md items-center gap-3 rounded-2xl bg-zinc-900 py-2 pr-2 pl-4 text-sm text-white shadow-lg"
    >
      <span className="flex-1">Nova versão disponível</span>
      <button
        type="button"
        disabled={updating}
        onClick={() => {
          setUpdating(true)
          // Activates the new version; the page reloads by itself when it takes over
          updateServiceWorker(true)
        }}
        className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 font-medium text-zinc-900 transition hover:bg-zinc-100 disabled:opacity-70"
      >
        <RefreshCw className={`size-4 ${updating ? 'animate-spin' : ''}`} aria-hidden />
        {updating ? 'Atualizando…' : 'Atualizar'}
      </button>
    </div>
  )
}
