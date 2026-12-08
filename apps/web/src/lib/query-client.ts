import { QueryClient } from '@tanstack/react-query'
import { ApiError, isWakingUpError } from './api'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Offline: try anyway, so the screen shows "Não foi possível conectar"
      // with a "Tentar de novo" button instead of loading forever.
      // When the connection comes back, the data reloads by itself.
      networkMode: 'always',
      // Server waking up (502/503/504): keep trying for about 1 minute.
      // Network errors: retry once. When the API said "no" (401, 403, 404...): don't retry.
      retry: (failureCount, error) => {
        if (isWakingUpError(error)) return failureCount < 6
        return !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failureCount < 1
      },
      retryDelay: (failureCount, error) => (isWakingUpError(error) ? 10_000 : Math.min(1000 * 2 ** failureCount, 30_000)),
    },
    mutations: {
      networkMode: 'always', // offline: show the error right away instead of waiting
    },
  },
})
