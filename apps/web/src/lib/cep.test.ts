import { afterEach, describe, expect, it, vi } from 'vitest'
import { lookupCep } from './cep'

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }))

/** Fake fetch: answers by service (viacep / brasilapi). */
function mockFetch(answers: { viacep: () => Promise<Response>; brasilapi?: () => Promise<Response> }) {
  const fetchMock = vi.fn((url: string) =>
    url.includes('viacep') ? answers.viacep() : (answers.brasilapi ?? (() => Promise.reject(new Error('sem rede'))))(),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('busca de CEP', () => {
  it('usa o ViaCEP e devolve rua, bairro, cidade e estado', async () => {
    const fetchMock = mockFetch({
      viacep: () =>
        json(200, { logradouro: 'Rua Luiz Delfino', bairro: 'Centro', localidade: 'Florianópolis', uf: 'SC' }),
    })

    expect(await lookupCep('88015-200')).toEqual({
      status: 'found',
      address: { street: 'Rua Luiz Delfino', neighborhood: 'Centro', city: 'Florianópolis', state: 'SC' },
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://viacep.com.br/ws/88015200/json/')
  })

  it('CEP inexistente no ViaCEP: "não encontrado", sem ir na BrasilAPI', async () => {
    const fetchMock = mockFetch({ viacep: () => json(200, { erro: true }) })
    expect(await lookupCep('99999999')).toEqual({ status: 'not-found' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('ViaCEP fora do ar: tenta a BrasilAPI', async () => {
    const fetchMock = mockFetch({
      viacep: () => json(500, {}),
      brasilapi: () => json(200, { street: '', neighborhood: '', city: 'Pinhalzinho', state: 'SC' }),
    })
    // CEP de cidade pequena: vem sem rua
    expect(await lookupCep('89870000')).toEqual({
      status: 'found',
      address: { street: '', neighborhood: '', city: 'Pinhalzinho', state: 'SC' },
    })
    expect(fetchMock.mock.calls[1][0]).toBe('https://brasilapi.com.br/api/cep/v1/89870000')
  })

  it('ViaCEP demorando: desiste e tenta a BrasilAPI', async () => {
    vi.useFakeTimers()
    // O ViaCEP nunca responde: só para quando o tempo limite cancela a busca
    const fetchMock = vi.fn((url: string, init?: RequestInit) =>
      url.includes('viacep')
        ? new Promise<Response>((_, reject) =>
            init?.signal?.addEventListener('abort', () => reject(new Error('abort'))),
          )
        : json(404, {}),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = lookupCep('01001000')
    await vi.advanceTimersByTimeAsync(4000)
    expect(await result).toEqual({ status: 'not-found' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('sem internet nos dois: "falhou" (o cliente preenche na mão)', async () => {
    mockFetch({ viacep: () => Promise.reject(new TypeError('Failed to fetch')) })
    expect(await lookupCep('01001000')).toEqual({ status: 'failed' })
  })

  it('busca cancelada (o cliente mudou o CEP) não vira "falhou"', async () => {
    const controller = new AbortController()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_, reject) =>
            init?.signal?.addEventListener('abort', () => reject(new Error('abort'))),
          ),
      ),
    )
    const result = lookupCep('01001000', controller.signal)
    controller.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  })
})
