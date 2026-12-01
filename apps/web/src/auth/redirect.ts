import type { User, UserRole } from './types'

/** Where each type of user lands after logging in. */
export function homePathFor(role: UserRole): string {
  return role === 'OWNER' ? '/painel' : '/agendamentos'
}

/** Only accepts paths inside the app ("/barbearia-do-ze"), never other sites. */
function safePath(path: string | null): string | null {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) {
    return null
  }
  return path
}

/**
 * Page to open after login/sign-up. Clients can go back to the page they came
 * from (?voltar=...). Owners always go to the dashboard.
 */
export function destinationFor(user: User, voltar: string | null): string {
  if (user.role === 'CLIENT') return safePath(voltar) ?? homePathFor('CLIENT')
  return homePathFor(user.role)
}
