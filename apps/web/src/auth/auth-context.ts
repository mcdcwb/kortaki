import { createContext, useContext } from 'react'
import type { RegisterBusinessInput, RegisterClientInput, User } from './types'

export type AuthContextValue = {
  user: User | null
  token: string | null
  /** True while checking the saved token when the app opens. */
  loading: boolean
  login: (email: string, password: string) => Promise<User>
  registerClient: (data: RegisterClientInput) => Promise<User>
  registerBusiness: (data: RegisterBusinessInput) => Promise<User>
  /**
   * Ends the session. `expired: true` means the user didn't click "Sair"
   * (e.g. the token expired), so after logging in again they go back to the
   * page they were on.
   */
  logout: (options?: { expired?: boolean }) => void
  /**
   * Demo accounts only: puts the whole demo back to the default. The accounts
   * are created again, so it comes back with a new login for the same account.
   */
  restoreDemo: () => Promise<User>
  /** Replaces the user's data after editing the profile. */
  updateUser: (user: User) => void
  /** True when the user left by clicking "Sair". */
  loggedOutByUser: boolean
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>')
  return context
}
