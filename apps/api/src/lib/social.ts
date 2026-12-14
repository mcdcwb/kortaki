// Social networks of a business. The owner can paste "@barbeariadoze",
// "barbeariadoze" or the full link: we keep only the username (or the
// address, for the website). Returns null when the value isn't valid.

/** "https://www.instagram.com/barbeariadoze/?hl=pt" -> URL, if it's from one of these sites. */
function linkFrom(value: string, hosts: string[]): URL | null {
  if (!/^(https?:\/\/)?([a-z0-9-]+\.)*[a-z0-9-]+\.[a-z]{2,}\//i.test(value)) return null
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
    const host = url.hostname.toLowerCase().replace(/^(www|m|web)\./, '')
    return hosts.includes(host) ? url : null
  } catch {
    return null
  }
}

/** First part of the path: "/barbeariadoze/reels" -> "barbeariadoze" */
const firstSegment = (url: URL) => decodeURIComponent(url.pathname.split('/').filter(Boolean)[0] ?? '')

export function normalizeInstagram(value: string): string | null {
  const url = linkFrom(value, ['instagram.com', 'instagr.am'])
  const user = (url ? firstSegment(url) : value).replace(/^@/, '').toLowerCase()
  return /^[a-z0-9._]{1,30}$/.test(user) ? user : null
}

export function normalizeTiktok(value: string): string | null {
  const url = linkFrom(value, ['tiktok.com'])
  const user = (url ? firstSegment(url) : value).replace(/^@/, '').toLowerCase()
  return /^[a-z0-9._]{2,24}$/.test(user) ? user : null
}

export function normalizeFacebook(value: string): string | null {
  const url = linkFrom(value, ['facebook.com', 'fb.com'])
  if (url) {
    // Profiles without a username: facebook.com/profile.php?id=123
    const id = url.searchParams.get('id')
    if (url.pathname.replace(/\/+$/, '') === '/profile.php') return id && /^\d{5,20}$/.test(id) ? `profile.php?id=${id}` : null
    value = firstSegment(url)
  }
  const page = value.replace(/^@/, '')
  if (/^profile\.php\?id=\d{5,20}$/.test(page)) return page
  return /^[A-Za-z0-9.-]{2,80}$/.test(page) ? page : null
}

export function normalizeWebsite(value: string): string | null {
  if (/\s/.test(value)) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname)) return null // needs a real domain, e.g. "site.com.br"
  const path = url.pathname === '/' ? '' : url.pathname
  const result = `${url.protocol}//${url.host}${path}${url.search}${url.hash}`
  return result.length <= 200 ? result : null
}
