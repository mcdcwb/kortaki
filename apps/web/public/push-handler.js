// Booking reminders (push notifications). Loaded by the app's service worker
// (see vite.config.ts > workbox.importScripts). Plain JS: runs as is.

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }

  event.waitUntil(
    self.registration.showNotification(data.title || 'Kortakí', {
      body: data.body || '',
      icon: '/pwa-192x192.png',
      lang: 'pt-BR',
      // Same tag = the "2 hours before" replaces the "1 day before" on the phone
      tag: data.tag,
      data: { url: data.url || '/agendamentos' },
    }),
  )
})

// Tapping the notification opens the booking in the app
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/agendamentos', self.location.origin).href

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin)
      if (open) {
        // App already open: bring it to the front and ask it to change screens
        await open.focus()
        open.postMessage({ type: 'open-url', url })
        return
      }
      await self.clients.openWindow(url)
    })(),
  )
})
