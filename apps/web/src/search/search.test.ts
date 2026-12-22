import { describe, expect, it } from 'vitest'
import {
  activeFilterCount,
  EMPTY_FILTERS,
  formatDistance,
  locationLabel,
  mapSummary,
  placeLine,
  pinPoints,
  pinsBody,
  placeProblemMessage,
  searchBody,
} from './search'

const CENTRO = { latitude: -25.4284, longitude: -49.2733 }

describe('pedido da busca', () => {
  it('sem nada escolhido, só a página', () => {
    expect(searchBody(EMPTY_FILTERS, { kind: 'none' }, 1)).toEqual({ page: 1 })
  })

  it('manda os filtros escolhidos, com a faixa de preço em centavos', () => {
    const body = searchBody(
      { q: '  corte ', type: 'BARBERSHOP', maxKm: 3, priceKey: '30-60', sort: 'price' },
      { kind: 'none' },
      2,
    )
    expect(body).toEqual({
      page: 2,
      q: 'corte',
      type: 'BARBERSHOP',
      maxKm: 3,
      minPriceCents: 3000,
      maxPriceCents: 6000,
      sort: 'price',
    })
    expect(searchBody({ ...EMPTY_FILTERS, priceKey: 'ate-30' }, { kind: 'none' }, 1)).toEqual({ page: 1, maxPriceCents: 3000 })
    expect(searchBody({ ...EMPTY_FILTERS, priceKey: 'acima-100' }, { kind: 'none' }, 1)).toEqual({ page: 1, minPriceCents: 10000 })
  })

  it('localização: celular vai como posição, bairro como texto, Perfil não manda nada', () => {
    expect(searchBody(EMPTY_FILTERS, { kind: 'device', coordinates: CENTRO }, 1)).toEqual({ page: 1, position: CENTRO })
    expect(searchBody(EMPTY_FILTERS, { kind: 'place', text: 'Batel' }, 1)).toEqual({ page: 1, place: 'Batel' })
    expect(searchBody(EMPTY_FILTERS, { kind: 'profile' }, 1)).toEqual({ page: 1 })
  })

  it('as próximas páginas reaproveitam a posição que a API devolveu (sem procurar o bairro de novo)', () => {
    const resolved = { ...CENTRO, source: 'place' as const }
    expect(searchBody(EMPTY_FILTERS, { kind: 'place', text: 'Batel' }, 2, resolved)).toEqual({ page: 2, position: CENTRO })
  })
})

describe('textos da busca', () => {
  it('origem da localização', () => {
    expect(locationLabel({ kind: 'device', coordinates: CENTRO })).toBe('Perto de você')
    expect(locationLabel({ kind: 'place', text: 'Batel' })).toBe('Bairro/CEP: Batel')
    expect(locationLabel({ kind: 'profile' })).toBe('Seu endereço')
    expect(locationLabel({ kind: 'none' })).toBeNull()
  })

  it('distância em metros até 1 km, depois em km', () => {
    expect(formatDistance(0)).toBe('50 m')
    expect(formatDistance(0.349)).toBe('350 m')
    expect(formatDistance(2.26)).toBe('2,3 km')
    expect(formatDistance(12.4)).toBe('12 km')
  })

  it('bairro (ou a cidade, sem bairro)', () => {
    expect(placeLine({ neighborhood: 'Batel', city: 'Curitiba' })).toBe('Batel')
    expect(placeLine({ neighborhood: null, city: 'Curitiba' })).toBe('Curitiba')
    expect(placeLine({ neighborhood: null, city: null })).toBeNull()
  })

  it('bairro não encontrado tem mensagem clara', () => {
    expect(placeProblemMessage('not_found', 'Batle')).toMatch(/Não encontramos "Batle"/)
    expect(placeProblemMessage('error', 'Batel')).toMatch(/Tente de novo/)
  })

  it('conta os filtros ligados (o texto não conta)', () => {
    expect(activeFilterCount({ ...EMPTY_FILTERS, q: 'corte' })).toBe(0)
    expect(activeFilterCount({ ...EMPTY_FILTERS, type: 'NAIL_SALON', sort: 'rating' })).toBe(2)
  })
})

describe('modo Mapa', () => {
  it('os pinos usam os mesmos filtros, sem a página, e a posição que a lista já resolveu', () => {
    const filters = { ...EMPTY_FILTERS, q: 'corte', maxKm: 5 as const }
    const resolved = { ...CENTRO, source: 'place' as const }
    expect(pinsBody(filters, { kind: 'place', text: 'Batel' }, resolved)).toEqual({
      q: 'corte',
      maxKm: 5,
      position: CENTRO,
    })
    expect(pinsBody(EMPTY_FILTERS, { kind: 'none' })).toEqual({})
  })

  it('resumo em cima do mapa', () => {
    expect(mapSummary(1, 1, 1)).toBe('1 estabelecimento no mapa')
    expect(mapSummary(5, 5, 7)).toBe('5 estabelecimentos no mapa (2 sem posição no mapa aparecem só na lista)')
    expect(mapSummary(5, 5, 6)).toBe('5 estabelecimentos no mapa (1 sem posição no mapa aparece só na lista)')
    expect(mapSummary(300, 310, 310)).toBe('300 estabelecimentos no mapa (mostrando os 300 primeiros de 310)')
    expect(mapSummary(0, 0, null)).toBe('0 estabelecimentos no mapa')
  })
})

describe('pinos com etiqueta', () => {
  const pin = (slug: string, distanceKm: number | null) => ({
    slug,
    name: `Lugar ${slug}`,
    type: null,
    latitude: -25.4,
    longitude: -49.2,
    distanceKm,
    isDemo: true,
  })

  it('os mais perto primeiro (são as etiquetas que ficam quando não cabem todas), sem posição no fim', () => {
    expect(pinPoints([pin('c', 5.2), pin('x', null), pin('a', 0.3), pin('b', 2)]).map((p) => p.id)).toEqual(['a', 'b', 'c', 'x'])
  })

  it('etiqueta: nome e, embaixo, a distância; sem localização, só o nome', () => {
    expect(pinPoints([pin('a', 0.3)])[0]).toMatchObject({ label: 'Lugar a', sublabel: '300 m' })
    expect(pinPoints([pin('a', null)])[0]!.sublabel).toBeUndefined()
  })
})
