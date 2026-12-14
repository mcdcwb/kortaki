// Booking reminders by notification (Web Push), on the phone's side.
//
// Works on Android (Chrome) and, on iPhone, only with the app installed on
// the home screen (iOS 16.4 or newer). The service worker that receives the
// notifications only exists in the built app (npm run build), not in "npm run dev".

export type PushState =
  | 'on'
  | 'off'
  /** The user blocked notifications for the site */
  | 'denied'
  /** iPhone in Safari: needs "Adicionar à Tela de Início" first */
  | 'needs-install'
  /** Browser without notifications (or "npm run dev", without service worker) */
  | 'unsupported'

export function isIos(): boolean {
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    // iPad with iPadOS says it's a Mac
    (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
  )
}

function isInstalled(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function browserSupportsPush(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

async function getRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!('serviceWorker' in navigator)) return undefined
  return navigator.serviceWorker.getRegistration()
}

/** This device's subscription, if notifications are on. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!browserSupportsPush()) return null
  const registration = await getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

export async function getPushState(): Promise<PushState> {
  if (!browserSupportsPush()) return isIos() && !isInstalled() ? 'needs-install' : 'unsupported'
  if (!(await getRegistration())) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  return (await currentSubscription()) ? 'on' : 'off'
}

/** The public key comes as base64url text; the browser wants bytes. */
function keyToBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

/**
 * Asks for permission (call it straight from the button tap: the iPhone only
 * shows the question after a tap) and subscribes this device.
 * Returns null when the user says no.
 */
export async function subscribeToPush(publicKey: string): Promise<PushSubscription | null> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return null

  const registration = await getRegistration()
  if (!registration) throw new Error('Notificações indisponíveis neste navegador.')

  return (
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }))
  )
}
