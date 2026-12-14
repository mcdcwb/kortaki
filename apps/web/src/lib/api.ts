const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:3333').replace(/\/+$/, '')

/** Full address of something in the API, for plain links (e.g. the .ics file). */
export const apiUrl = (path: string) => `${API_URL}${path}`

// ─── "Server waking up" ──────────────────────────────────
// The free API server sleeps when nobody uses it and takes up to ~1 minute
// to wake up. A request taking longer than this shows a message on screen.

const SLOW_AFTER_MS = 3000

let slowRequests = 0
const listeners = new Set<() => void>()

function setSlow(change: 1 | -1) {
  slowRequests += change
  listeners.forEach((listener) => listener())
}

/** For the "Ligando o servidor..." bar: true while some request is taking long. */
export const slowRequestStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  isSlow: () => slowRequests > 0,
}

/** Called when the app opens: starts waking the server while the user looks at the screen. */
export function wakeUpServer() {
  apiRequest('/health').catch(() => {
    // Offline or still waking: the screens show their own message
  })
}

/** The server answers 502/503/504 for a few seconds while it wakes up. */
export function isWakingUpError(error: unknown): boolean {
  return error instanceof ApiError && [502, 503, 504].includes(error.status)
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Message per field, e.g. { email: "Email inválido" } */
    public readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message)
  }
}

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Sent as JSON */
  body?: unknown
  /** Sent as a file upload (multipart). Use instead of body. */
  formData?: FormData
  token?: string | null
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.token) headers.Authorization = `Bearer ${options.token}`

  let response: Response
  let slow = false
  // Image uploads are slow because of the file, not the server: no message for them
  const timer = options.formData
    ? undefined
    : setTimeout(() => {
        slow = true
        setSlow(1)
      }, SLOW_AFTER_MS)

  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.formData ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
    })
  } catch {
    throw new ApiError(0, 'Não foi possível conectar. Verifique sua internet e tente de novo.')
  } finally {
    clearTimeout(timer)
    if (slow) setSlow(-1)
  }

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.message ??
        ([502, 503, 504].includes(response.status)
          ? 'O servidor está ligando. Tente de novo em alguns segundos.'
          : 'Erro inesperado. Tente novamente.'),
      data?.fieldErrors ?? {},
    )
  }

  return data as T
}
