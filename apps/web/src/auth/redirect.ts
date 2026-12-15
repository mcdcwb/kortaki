import type { User, UserRole } from './types'

/** Where each type of user lands after logging in. */
export function homePathFor(role: UserRole): string {
  return role === 'OWNER' ? '/painel' : '/inicio'
}

/**
 * Only accepts pages of the app itself ("/barbearia-do-ze", "/x/agendar?hora=10:00"),
 * never another site. Besides "//site.com" and "/\\site.com", browsers drop tabs and
 * line breaks inside addresses ("/<tab>/site.com" becomes "//site.com"), so the
 * address is also resolved and must stay on the same site.
 */
export function safePath(path: string | null): string | null {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return null
  if (/[\u0000-\u001f\u007f\\]/.test(path)) return null // control characters and backslashes

  const base = 'https://kortaki.invalid'
  try {
    const url = new URL(path, base)
    if (url.origin !== base) return null
    return url.pathname + url.search + url.hash
  } catch {
    return null
  }
}

/** "/entrar" or "/cadastro" that comes back to `path` after logging in (if it's a page of the app). */
export function authLink(screen: '/entrar' | '/cadastro', path: string | null): string {
  const back = safePath(path)
  return back ? `${screen}?voltar=${encodeURIComponent(back)}` : screen
}

/**
 * The same "?voltar=" when switching between "Entrar" and "Criar conta",
 * so the way back isn't lost.
 */
export function switchAuthScreen(screen: '/entrar' | '/cadastro', searchParams: URLSearchParams): string {
  return authLink(screen, searchParams.get('voltar'))
}

/**
 * Page to open after login/sign-up. Clients can go back to the page they came
 * from (?voltar=...). Owners always go to the dashboard.
 */
export function destinationFor(user: User, voltar: string | null): string {
  if (user.role === 'CLIENT') return safePath(voltar) ?? homePathFor('CLIENT')
  return homePathFor(user.role)
}
