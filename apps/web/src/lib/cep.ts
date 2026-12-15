// CEP lookup: ViaCEP first; if it fails or takes too long, BrasilAPI.
// Reusable by any address form (today, the client's Perfil).

export type CepResult = {
  /** Can come empty (small towns have one CEP for the whole city) */
  street: string
  neighborhood: string
  city: string
  /** "PR" */
  state: string
}

/** Each service gets this long before trying the next one. */
const TIMEOUT_MS = 4000

class ServiceFailed extends Error {}

/** fetch that gives up after `ms` (or when `signal` is aborted). */
async function fetchJson(
  url: string,
  signal: AbortSignal | undefined,
  ms: number,
): Promise<{ status: number; body: unknown }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort)
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
    const body = await response.json().catch(() => null)
    return { status: response.status, body }
  } catch {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    throw new ServiceFailed() // no internet, timeout, CORS...
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** null = this CEP doesn't exist. Throws ServiceFailed when ViaCEP didn't answer properly. */
async function viaCep(cep: string, signal?: AbortSignal): Promise<CepResult | null> {
  const { status, body } = await fetchJson(`https://viacep.com.br/ws/${cep}/json/`, signal, TIMEOUT_MS)
  if (status !== 200 || !body || typeof body !== 'object') throw new ServiceFailed()
  const data = body as Record<string, unknown>
  if (data.erro) return null // { "erro": true }: CEP not found
  return {
    street: str(data.logradouro),
    neighborhood: str(data.bairro),
    city: str(data.localidade),
    state: str(data.uf),
  }
}

async function brasilApi(cep: string, signal?: AbortSignal): Promise<CepResult | null> {
  const { status, body } = await fetchJson(`https://brasilapi.com.br/api/cep/v1/${cep}`, signal, TIMEOUT_MS)
  if (status === 404) return null
  if (status !== 200 || !body || typeof body !== 'object') throw new ServiceFailed()
  const data = body as Record<string, unknown>
  return {
    street: str(data.street),
    neighborhood: str(data.neighborhood),
    city: str(data.city),
    state: str(data.state),
  }
}

export type CepLookup =
  | { status: 'found'; address: CepResult }
  | { status: 'not-found' }
  /** Both services failed (no internet, error, too slow): the client fills it in by hand */
  | { status: 'failed' }

/** Looks up an 8-digit CEP. An aborted lookup rejects with AbortError. */
export async function lookupCep(cep: string, signal?: AbortSignal): Promise<CepLookup> {
  const digits = cep.replace(/\D/g, '')
  if (digits.length !== 8) return { status: 'not-found' }

  for (const service of [viaCep, brasilApi]) {
    try {
      const address = await service(digits, signal)
      return address ? { status: 'found', address } : { status: 'not-found' }
    } catch (error) {
      if (!(error instanceof ServiceFailed)) throw error // aborted: a newer lookup took its place
    }
  }
  return { status: 'failed' }
}
