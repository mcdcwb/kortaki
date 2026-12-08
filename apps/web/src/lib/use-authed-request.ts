import { useCallback } from 'react'
import { useAuth } from '../auth/auth-context'
import { ApiError, apiRequest, type RequestOptions } from './api'

/** Calls the API as the logged-in user. An expired login sends them to the login screen. */
export function useAuthedRequest() {
  const { token, logout } = useAuth()

  return useCallback(
    async <T>(path: string, options: Omit<RequestOptions, 'token'> = {}) => {
      try {
        return await apiRequest<T>(path, { ...options, token })
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) logout({ expired: true })
        throw error
      }
    },
    [token, logout],
  )
}
