import type { ReactNode } from 'react'
import { Navigate, useLocation, useSearchParams } from 'react-router'
import { FullScreenLoader } from '../components/FullScreenLoader'
import { useAuth } from './auth-context'
import { destinationFor, homePathFor } from './redirect'
import type { UserRole } from './types'

/** Only lets in logged-in users of the given type. */
export function RequireRole({ role, children }: { role: UserRole; children: ReactNode }) {
  const { user, loading, loggedOutByUser } = useAuth()
  const location = useLocation()

  if (loading) return <FullScreenLoader />

  if (!user) {
    // Clicked "Sair": just go to the login screen
    if (loggedOutByUser) return <Navigate to="/entrar" replace />

    // Not logged in (or session expired): come back here after logging in
    const voltar = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/entrar?voltar=${voltar}`} replace />
  }

  if (user.role !== role) return <Navigate to={homePathFor(user.role)} replace />

  return children
}

/**
 * For login and sign-up screens: if the user is already logged in (or just
 * logged in), send them to their area.
 */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const [searchParams] = useSearchParams()

  if (loading) return <FullScreenLoader />
  if (user) return <Navigate to={destinationFor(user, searchParams.get('voltar'))} replace />

  return children
}

/** "/" sends each user to the right place. */
export function HomeRedirect() {
  const { user, loading } = useAuth()

  if (loading) return <FullScreenLoader />
  return <Navigate to={user ? homePathFor(user.role) : '/entrar'} replace />
}
