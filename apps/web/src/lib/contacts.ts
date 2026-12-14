// Contacts and social networks of a business: types and the links that open
// the phone, WhatsApp, the networks and the map apps.

export type PhoneType = 'LANDLINE' | 'MOBILE'

export type Contact = { phone: string; type: PhoneType; whatsapp: boolean }

export type SocialLinks = {
  instagram: string | null
  facebook: string | null
  tiktok: string | null
  website: string | null
}

export const PHONE_TYPE_LABEL: Record<PhoneType, string> = { LANDLINE: 'Fixo', MOBILE: 'Celular' }

/** Opens the phone app, ready to call. Numbers are saved with DDD, without +55. */
export const callLink = (phone: string) => `tel:+55${phone}`

/**
 * Opens a chat in the WhatsApp app (or WhatsApp Web on a computer).
 * Works for celular (DDD + 9 digits) and fixo (DDD + 8 digits, WhatsApp Business).
 */
export const whatsappLink = (phone: string) => `https://wa.me/55${phone}`

export const socialLinks = {
  instagram: (user: string) => `https://www.instagram.com/${user}`,
  facebook: (page: string) => `https://www.facebook.com/${page}`,
  tiktok: (user: string) => `https://www.tiktok.com/@${user}`,
}

// ─── Map apps ────────────────────────────────────────────
// Links that open the app when it's installed and the website otherwise
// (on iPhone these are "universal links").

export const mapLinks = {
  googleMaps: (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`,
  waze: (address: string) => `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`,
  appleMaps: (address: string) => `https://maps.apple.com/?q=${encodeURIComponent(address)}`,
  /**
   * Android: a location link ("geo:"). The phone itself shows the list of
   * installed apps that open locations (Google Maps, Waze, Uber, 99...).
   * Without any of them, it falls back to Google Maps on the web.
   */
  android: (address: string) => {
    const fallback = encodeURIComponent(mapLinks.googleMaps(address))
    return `intent://0,0?q=${encodeURIComponent(address)}#Intent;scheme=geo;S.browser_fallback_url=${fallback};end`
  },
}

export function isAndroid(): boolean {
  return /android/i.test(navigator.userAgent)
}
