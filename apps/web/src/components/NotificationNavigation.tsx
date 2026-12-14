import { useEffect } from 'react'
import { useNavigate } from 'react-router'

/**
 * A reminder tapped while the app is already open: the service worker
 * (public/push-handler.js) asks the app to open the booking.
 */
export function NotificationNavigation() {
  const navigate = useNavigate()

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    function handleMessage(event: MessageEvent) {
      if (event.data?.type !== 'open-url' || typeof event.data.url !== 'string') return
      const url = new URL(event.data.url, window.location.origin)
      if (url.origin !== window.location.origin) return
      navigate(url.pathname + url.search + url.hash)
    }

    navigator.serviceWorker.addEventListener('message', handleMessage)
    return () => navigator.serviceWorker.removeEventListener('message', handleMessage)
  }, [navigate])

  return null
}
