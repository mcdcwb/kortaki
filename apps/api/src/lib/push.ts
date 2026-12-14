import { sendNotification, WebPushError } from 'web-push'
import { env } from '../env.js'

// Push notifications (Web Push). The phone's browser gives us an "endpoint"
// (an address at Google, Apple, Mozilla...) and two keys. We send the message,
// encrypted, to that address, and the push service delivers it to the phone.

export type PushTarget = { endpoint: string; p256dh: string; auth: string }

export type PushMessage = {
  title: string
  body: string
  /** Screen of the app opened when the notification is tapped */
  url: string
  /** A new notification with the same tag replaces the old one on the phone */
  tag: string
}

export type SendResult = 'sent' | 'gone' | 'failed'

/** Sends one notification to one device. Never throws. */
export type PushSender = (
  target: PushTarget,
  message: PushMessage,
  options: { ttlSeconds: number; urgent: boolean },
) => Promise<SendResult>

export const pushEnabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)

/**
 * Only the real push services are accepted, so the API never sends requests
 * to an address someone made up.
 */
const PUSH_HOSTS = [
  'fcm.googleapis.com', // Chrome, Android
  'push.apple.com', // Safari, iPhone (web.push.apple.com)
  'push.services.mozilla.com', // Firefox
  'notify.windows.com', // Edge (old)
]

export function isAllowedEndpoint(endpoint: string): boolean {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  if (url.protocol !== 'https:') return false
  return PUSH_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))
}

export const sendPush: PushSender = async (target, message, { ttlSeconds, urgent }) => {
  if (!pushEnabled) return 'failed'
  try {
    await sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(message),
      {
        vapidDetails: {
          subject: env.VAPID_SUBJECT,
          publicKey: env.VAPID_PUBLIC_KEY!,
          privateKey: env.VAPID_PRIVATE_KEY!,
        },
        TTL: Math.max(60, Math.round(ttlSeconds)), // after this, the push service gives up delivering
        urgency: urgent ? 'high' : 'normal',
        timeout: 10_000,
      },
    )
    return 'sent'
  } catch (error) {
    // 404/410: the user turned notifications off or uninstalled the app
    if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) return 'gone'
    console.error('Falha ao enviar notificação:', error instanceof WebPushError ? error.statusCode : error)
    return 'failed'
  }
}
