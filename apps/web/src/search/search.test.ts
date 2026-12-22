import { describe, expect, it } from 'vitest'
import {
  activeFilterCount,
  EMPTY_FILTERS,
  formatDistance,
  locationLabel,
  placeLine,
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
