import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { geocoding, setGeocodingApi, USER_AGENT, type GeocodeResult } from '../src/lib/geocoding.js'
import { backfillCoordinates } from '../src/lib/geocode-backfill.js'
import { prisma } from '../src/lib/prisma.js'
import { api, bearer, createOwner } from './helpers.js'

const ADDRESS = {
  zipCode: '80010-000',
  street: 'Rua Luiz Delfino',
  number: '123',
  complement: 'Sala 2',
  neighborhood: 'Centro',
  city: 'Curitiba',
  state: 'PR',
}
const SPOT = { latitude: -25.4284, longitude: -49.2733 }

/** Fake map service: answers `result` and counts the lookups. */
function fakeGeocoding(result: GeocodeResult = { status: 'found', coordinates: SPOT }) {
  const calls: unknown[] = []
  const fake = {
    result,
    calls,
    api: {
      geocodeAddress: async (address: unknown) => {
        calls.push(address)
        return fake.result
      },
      geocodeZipCode: async () => fake.result,
      geocodePlace: async () => fake.result,
    },
  }
  setGeocodingApi(fake.api)
  return fake
}

const save = (token: string, body: object) => api().patch('/owner/establishment').set(bearer(token)).send(body)

describe('tipo do estabelecimento', () => {
  it('é obrigatório no cadastro e fica salvo', async () => {
    const res = await api()
      .post('/auth/register/business')
      .send({ name: 'Dono', email: 'dono-tipo@teste.com', phone: '41999990000', password: 'senha12345', businessName: 'Esmalteria' })
      .expect(400)
    expect(res.body.fieldErrors).toEqual({ businessType: 'Escolha o tipo do negócio' })

    const { token } = await createOwner('Unhas da Bia', 'NAIL_SALON')
    const me = await api().get('/owner/establishment').set(bearer(token)).expect(200)
    expect(me.body.establishment.type).toBe('NAIL_SALON')
  })

  it('o dono troca em Ajustes; tipo inválido é recusado', async () => {
    const { token } = await createOwner()
    const res = await save(token, { type: 'BEAUTY_SALON' }).expect(200)
    expect(res.body.establishment.type).toBe('BEAUTY_SALON')

    const bad = await save(token, { type: 'PADARIA' }).expect(400)
    expect(bad.body.fieldErrors).toEqual({ type: 'Escolha o tipo do negócio' })
  })

  it('Cabeleireiro(a) vale no cadastro, em Ajustes e no filtro da busca', async () => {
    const { token } = await createOwner('Cabelos da Lu', 'HAIRDRESSER')
    expect((await api().get('/owner/establishment').set(bearer(token))).body.establishment.type).toBe('HAIRDRESSER')

    const other = await createOwner('Outro Lugar', 'BEAUTY_SALON')
    expect((await save(other.token, { type: 'HAIRDRESSER' }).expect(200)).body.establishment.type).toBe('HAIRDRESSER')
    await save(other.token, { type: 'BEAUTY_SALON' }).expect(200)

    // Na busca (precisa de um serviço feito por alguém)
    const service = (
      await api().post('/owner/services').set(bearer(token)).send({ name: 'Corte', priceCents: 5000, durationMinutes: 30 }).expect(201)
    ).body.service.id
    await api().post('/owner/professionals').set(bearer(token)).send({ name: 'Lu', serviceIds: [service] }).expect(201)
    const res = await api().post('/public/search').send({ type: 'HAIRDRESSER' }).expect(200)
    expect(res.body.results.map((r: { name: string }) => r.name)).toEqual(['Cabelos da Lu'])
  })
})

describe('posição no mapa', () => {
  it('calcula a partir do endereço ao salvar', async () => {
    const geo = fakeGeocoding()
    const { token } = await createOwner()

    const res = await save(token, ADDRESS).expect(200)
    expect(res.body.geocoding).toBe('found')
    expect(res.body.establishment).toMatchObject(SPOT)
    expect(geo.calls).toHaveLength(1)
    expect(geo.calls[0]).toMatchObject({ street: 'Rua Luiz Delfino', number: '123', city: 'Curitiba', zipCode: '80010000' })
  })

  it('só procura de novo quando o endereço muda', async () => {
    const geo = fakeGeocoding()
    const { token } = await createOwner()
    await save(token, ADDRESS).expect(200)

    // Mesmo endereço (a tela sempre manda tudo), outra coisa mudou, ou só o complemento
    const same = await save(token, { ...ADDRESS, description: 'Oi' }).expect(200)
    expect(same.body.geocoding).toBeNull()
    await save(token, { name: 'Outro nome' }).expect(200)
    await save(token, { ...ADDRESS, complement: 'Sala 9' }).expect(200)
    await save(token, { ...ADDRESS, street: '  rua luiz   delfino ' }).expect(200) // só espaços e maiúsculas
    expect(geo.calls).toHaveLength(1)

    geo.result = { status: 'found', coordinates: { latitude: -25.44, longitude: -49.28 } }
    const moved = await save(token, { ...ADDRESS, number: '500' }).expect(200)
    expect(moved.body.geocoding).toBe('found')
    expect(moved.body.establishment).toMatchObject({ latitude: -25.44, longitude: -49.28 })
    expect(geo.calls).toHaveLength(2)
  })

  it('não achou: fica sem posição, avisa, e o dono marca no mapa', async () => {
    const geo = fakeGeocoding({ status: 'not_found' })
    const { token } = await createOwner()

    const res = await save(token, ADDRESS).expect(200)
    expect(res.body.geocoding).toBe('not_found')
    expect(res.body.establishment).toMatchObject({ latitude: null, longitude: null })

    // Salvar de novo o mesmo endereço não pergunta outra vez
    await save(token, ADDRESS).expect(200)
    expect(geo.calls).toHaveLength(1)

    // O pino do dono vale, sem procurar
    const pinned = await save(token, { ...ADDRESS, latitude: -25.5, longitude: -49.3 }).expect(200)
    expect(pinned.body.geocoding).toBeNull()
    expect(pinned.body.establishment).toMatchObject({ latitude: -25.5, longitude: -49.3 })
    expect(geo.calls).toHaveLength(1)

    // Depois, salvar sem mudar o endereço mantém o pino
    const kept = await save(token, { ...ADDRESS, description: 'Oi' }).expect(200)
    expect(kept.body.establishment).toMatchObject({ latitude: -25.5, longitude: -49.3 })
  })

  it('o pino arrastado vale também sem mandar o endereço', async () => {
    const geo = fakeGeocoding()
    const { token } = await createOwner()
    await save(token, ADDRESS).expect(200)

    const res = await save(token, { latitude: -25.43, longitude: -49.27 }).expect(200)
    expect(res.body.establishment).toMatchObject({ latitude: -25.43, longitude: -49.27 })
    await save(token, ADDRESS).expect(200)
    expect(geo.calls).toHaveLength(1)
  })

  it('serviço fora do ar: fica sem posição e tenta de novo no próximo salvar', async () => {
    const geo = fakeGeocoding({ status: 'error' })
    const { token } = await createOwner()

    const res = await save(token, ADDRESS).expect(200)
    expect(res.body.geocoding).toBe('error')
    expect(res.body.establishment.latitude).toBeNull()

    geo.result = { status: 'found', coordinates: SPOT }
    const retry = await save(token, ADDRESS).expect(200)
    expect(retry.body.establishment).toMatchObject(SPOT)
    expect(geo.calls).toHaveLength(2)
  })

  it('recusa pino pela metade ou fora dos limites', async () => {
    fakeGeocoding()
    const { token } = await createOwner()
    await save(token, { latitude: -25.4 }).expect(400)
    await save(token, { latitude: -25.4, longitude: 200 }).expect(400)
    await save(token, { latitude: 'perto', longitude: -49 }).expect(400)
  })
})

// ─── Preencher os que já existem ─────────────────────────

describe('preencher coordenadas (geocode:backfill)', () => {
  it('preenche só quem não tem posição, sem mexer no resto', async () => {
    const geo = fakeGeocoding({ status: 'not_found' })
    const pending = await createOwner('Barbearia Antiga')
    const notFound = await createOwner('Salão Sumido', 'BEAUTY_SALON')
    const done = await createOwner('Já Marcado')
    const noAddress = await createOwner('Sem Endereço')
    await save(pending.token, ADDRESS).expect(200) // não achou na hora
    await save(notFound.token, { ...ADDRESS, number: '999' }).expect(200)
    await save(done.token, { ...ADDRESS, latitude: -25.1, longitude: -49.1 }).expect(200)

    // Como estava antes da busca existir: nunca procurado
    const pendingSlug = (await api().get('/owner/establishment').set(bearer(pending.token))).body.establishment.slug
    await prisma.establishment.update({ where: { slug: pendingSlug }, data: { geocodedAddress: null } })
    const before = await prisma.establishment.findUniqueOrThrow({ where: { slug: pendingSlug } })

    geo.calls.length = 0
    geo.api.geocodeAddress = async (address) => {
      geo.calls.push(address)
      return (address as { number: string }).number === '999'
        ? { status: 'not_found' }
        : { status: 'found', coordinates: SPOT }
    }

    const result = await backfillCoordinates(prisma)
    expect(result.found).toEqual([pendingSlug])
    expect(result.notFound).toEqual([]) // "999" já foi procurado sem sucesso com este endereço
    expect(result.skipped).toBe(2) // o "999" e o sem endereço
    expect(geo.calls).toHaveLength(1)

    const after = await prisma.establishment.findUniqueOrThrow({ where: { slug: pendingSlug } })
    expect(after).toMatchObject({ ...before, ...SPOT, geocodedAddress: expect.any(String), updatedAt: expect.any(Date) })
    expect(noAddress).toBeTruthy()

    const doneRow = await prisma.establishment.findFirstOrThrow({ where: { name: 'Já Marcado' } })
    expect(doneRow).toMatchObject({ latitude: -25.1, longitude: -49.1 })
  })

  it('não mexe na demonstração (posição fixa)', async () => {
    const geo = fakeGeocoding()
    const { token } = await createOwner('Demo')
    await save(token, ADDRESS).expect(200)
    await prisma.establishment.updateMany({ data: { isDemo: true, latitude: null, longitude: null, geocodedAddress: null } })
    geo.calls.length = 0

    const result = await backfillCoordinates(prisma)
    expect(result.found).toEqual([])
    expect(geo.calls).toHaveLength(0)
  })
})

// ─── A migração: tipo pelo nome ──────────────────────────

function guessTypeSql(): string {
  const dir = path.resolve('prisma/migrations')
  const folder = readdirSync(dir).find((name) => name.endsWith('_establishment_search'))!
  const sql = readFileSync(path.join(dir, folder, 'migration.sql'), 'utf8')
  return sql.slice(sql.indexOf('-- guess-type:start'), sql.indexOf('-- guess-type:end'))
}

describe('migração: tipo dos estabelecimentos antigos', () => {
  it('preenche só quando o nome deixa claro', async () => {
    const names = ['Barbearia Machado', 'Salão da Ana', 'Studio Beleza Pura', 'Esmalteria Rosa', 'Unhas & Cia', 'Espaço Zen', 'Barber Shop 41']
    for (const name of names) await createOwner(name)
    await prisma.establishment.updateMany({ data: { type: null } })

    await prisma.$executeRawUnsafe(guessTypeSql())

    const rows = await prisma.establishment.findMany({ select: { name: true, type: true } })
    const typeOf = (name: string) => rows.find((r) => r.name === name)!.type
    expect(typeOf('Barbearia Machado')).toBe('BARBERSHOP')
    expect(typeOf('Barber Shop 41')).toBe('BARBERSHOP')
    expect(typeOf('Salão da Ana')).toBe('BEAUTY_SALON')
    expect(typeOf('Studio Beleza Pura')).toBe('BEAUTY_SALON')
    expect(typeOf('Esmalteria Rosa')).toBe('NAIL_SALON')
    expect(typeOf('Unhas & Cia')).toBe('NAIL_SALON')
    expect(typeOf('Espaço Zen')).toBeNull() // não dá para saber: o dono escolhe
  })
})

// ─── Os serviços de mapa de verdade (com a internet simulada) ─

describe('serviços de mapa', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  type Reply = { status?: number; body: unknown }
  function stubFetch(reply: (url: string) => Reply) {
    const requests: { url: string; headers: Record<string, string>; at: number }[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      requests.push({ url, headers: (init?.headers ?? {}) as Record<string, string>, at: Date.now() })
      const { status = 200, body } = reply(url)
      return new Response(JSON.stringify(body), { status })
    })
    return requests
  }

  it('CEP: tenta a BrasilAPI primeiro e só usa o Nominatim se não vier a posição', async () => {
    setGeocodingApi() // os de verdade
    const requests = stubFetch((url) =>
      url.includes('brasilapi')
        ? url.endsWith('81000001')
          ? { body: { cep: '81000001', location: { type: 'Point', coordinates: { latitude: '-25.48', longitude: '-49.29' } } } }
          : { body: { cep: '81000002', location: { type: 'Point', coordinates: {} } } }
        : { body: [{ lat: '-25.5', lon: '-49.3' }] },
    )

    expect(await geocoding().geocodeZipCode('81000-001')).toEqual({
      status: 'found',
      coordinates: { latitude: -25.48, longitude: -49.29 },
    })
    expect(requests.map((r) => new URL(r.url).host)).toEqual(['brasilapi.com.br'])

    expect(await geocoding().geocodeZipCode('81000002')).toEqual({
      status: 'found',
      coordinates: { latitude: -25.5, longitude: -49.3 },
    })
    expect(requests.map((r) => new URL(r.url).host)).toEqual([
      'brasilapi.com.br',
      'brasilapi.com.br',
      'nominatim.openstreetmap.org',
    ])
  })

  it('Nominatim: identifica o app, no máximo 1 pedido por segundo e guarda o resultado', async () => {
    setGeocodingApi()
    const requests = stubFetch(() => ({ body: [] }))
    const address = { zipCode: null, street: 'Rua Inexistente', number: '10', neighborhood: 'Centro', city: 'Curitiba', state: 'PR' }

    expect(await geocoding().geocodeAddress(address)).toEqual({ status: 'not_found' })
    // Com número e sem número (sem CEP, não tenta a BrasilAPI)
    expect(requests).toHaveLength(2)
    expect(requests[0]!.headers['User-Agent']).toBe(USER_AGENT)
    expect(USER_AGENT).toMatch(/^Kortaki\/1\.0 \(\+https:\/\/github\.com\/mcdcwb\/kortaki/)
    expect(new URL(requests[0]!.url).searchParams.get('street')).toBe('10 Rua Inexistente')
    expect(requests[1]!.at - requests[0]!.at).toBeGreaterThanOrEqual(1000)

    // O mesmo endereço de novo: responde da memória, sem pedir
    await geocoding().geocodeAddress(address)
    expect(requests).toHaveLength(2)
  })

  it('sem resposta: "error" (e não guarda, para tentar de novo)', async () => {
    setGeocodingApi()
    const requests = stubFetch(() => ({ status: 503, body: {} }))
    expect(await geocoding().geocodeZipCode('82000003')).toEqual({ status: 'error' })
    expect(requests).toHaveLength(2)
    await geocoding().geocodeZipCode('82000003')
    expect(requests).toHaveLength(4)
  })
})
