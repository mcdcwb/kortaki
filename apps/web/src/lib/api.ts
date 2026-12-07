const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3333'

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
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.formData ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
    })
  } catch {
    throw new ApiError(0, 'Não foi possível conectar. Verifique sua internet e tente de novo.')
  }

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.message ?? 'Erro inesperado. Tente novamente.',
      data?.fieldErrors ?? {},
    )
  }

  return data as T
}
