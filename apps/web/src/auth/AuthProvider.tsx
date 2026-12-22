import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError, apiRequest } from '../lib/api'
import { queryClient } from '../lib/query-client'
import { AuthContext, type AuthContextValue } from './auth-context'
import type { AuthResponse, RegisterBusinessInput, RegisterClientInput, User } from './types'
import { resetSearchState } from '../search/search-store'

const TOKEN_KEY = 'kortaki.token'

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

function saveToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Storage blocked (e.g. private mode): the user stays logged in until the page reloads
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(readToken)
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(() => readToken() !== null)
  const [loggedOutByUser, setLoggedOutByUser] = useState(false)

  // When the app opens with a saved token, ask the API who the user is.
  useEffect(() => {
    const saved = readToken()
    if (!saved) return

    apiRequest<{ user: User }>('/auth/me', { token: saved })
      .then(({ user }) => setUser(user))
      .catch((error) => {
        // Expired or invalid token: forget it. Other errors (API offline)
        // keep the token so the user is not logged out for no reason.
        if (error instanceof ApiError && error.status === 401) {
          saveToken(null)
          setToken(null)
        }
      })
      .finally(() => setLoading(false))
  }, [])

  const startSession = useCallback((response: AuthResponse) => {
    queryClient.clear() // never show data from a previous account
    saveToken(response.token)
    setToken(response.token)
    setUser(response.user)
    setLoggedOutByUser(false)
    return response.user
  }, [])

  const login = useCallback(
    async (email: string, password: string) =>
      startSession(
        await apiRequest<AuthResponse>('/auth/login', {
          method: 'POST',
          body: { email, password },
        }),
      ),
    [startSession],
  )

  const registerClient = useCallback(
    async (data: RegisterClientInput) =>
      startSession(
        await apiRequest<AuthResponse>('/auth/register/client', { method: 'POST', body: data }),
      ),
    [startSession],
  )

  const registerBusiness = useCallback(
    async (data: RegisterBusinessInput) =>
      startSession(
        await apiRequest<AuthResponse>('/auth/register/business', { method: 'POST', body: data }),
      ),
    [startSession],
  )

  const restoreDemo = useCallback(
    async () =>
      startSession(await apiRequest<AuthResponse>('/demo/restore', { method: 'POST', token })),
    [startSession, token],
  )

  const logout = useCallback((options?: { expired?: boolean }) => {
    queryClient.clear()
    resetSearchState()
    saveToken(null)
    setToken(null)
    setUser(null)
    setLoggedOutByUser(!options?.expired)
  }, [])

  const updateUser = useCallback((updated: User) => setUser(updated), [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      loading,
      login,
      registerClient,
      registerBusiness,
      restoreDemo,
      logout,
      updateUser,
      loggedOutByUser,
    }),
    [user, token, loading, login, registerClient, registerBusiness, restoreDemo, logout, updateUser, loggedOutByUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
