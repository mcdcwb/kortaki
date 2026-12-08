import { QueryClient } from '@tanstack/react-query'
import { ApiError } from './api'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Offline: try anyway, so the screen shows "Não foi possível conectar"
      // with a "Tentar de novo" button instead of loading forever.
      // When the connection comes back, the data reloads by itself.
      networkMode: 'always',
      // Retry once on network errors, but not when the API said "no" (401, 403, 404...)
      retry: (failureCount, error) =>
        !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failureCount < 1,
    },
    mutations: {
      networkMode: 'always', // offline: show the error right away instead of waiting
    },
  },
})
