import { describe, expect, it } from 'vitest'
import {
  LAST_ESTABLISHMENT_KEY,
  rememberEstablishment,
  rememberedEstablishment,
  splashView,
} from './splash'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    data,
  }
}

describe('quando a tela de abertura aparece', () => {
  it('no navegador, nada antes de meio segundo (carregou rápido não pisca)', () => {
    expect(splashView(0, false)).toEqual({ background: false, content: false, slowHint: false })
    expect(splashView(499, false)).toEqual({ background: false, content: false, slowHint: false })
    expect(splashView(500, false)).toEqual({ background: true, content: true, slowHint: false })
  })

  it('no app instalado, o fundo escuro fica desde o começo (continua a tela do Android)', () => {
    expect(splashView(0, true)).toEqual({ background: true, content: false, slowHint: false })
    expect(splashView(600, true)).toEqual({ background: true, content: true, slowHint: false })
  })

  it('servidor acordando: "Preparando tudo..." depois de 5 segundos', () => {
    expect(splashView(4999, true).slowHint).toBe(false)
    expect(splashView(5000, true).slowHint).toBe(true)
    expect(splashView(5000, false).slowHint).toBe(true)
  })
})

describe('último estabelecimento guardado no aparelho', () => {
  const demo = { slug: 'barbearia-demo', name: 'Barbearia Demonstrativa', logoUrl: '/demo/logo.png' }

  it('guarda nome e logo e devolve ao abrir o mesmo estabelecimento', () => {
    const storage = memoryStorage()
    rememberEstablishment(demo, storage)
    expect(rememberedEstablishment('barbearia-demo', storage)).toEqual(demo)
  })

  it('outro estabelecimento: nada (mostra o Kortakí)', () => {
    const storage = memoryStorage()
    rememberEstablishment(demo, storage)
    expect(rememberedEstablishment('outro-salao', storage)).toBeNull()
  })

  it('o mais recente substitui o anterior', () => {
    const storage = memoryStorage()
    rememberEstablishment(demo, storage)
    rememberEstablishment({ slug: 'salao-x', name: 'Salão X', logoUrl: null }, storage)
    expect(rememberedEstablishment('barbearia-demo', storage)).toBeNull()
    expect(rememberedEstablishment('salao-x', storage)).toEqual({ slug: 'salao-x', name: 'Salão X', logoUrl: null })
  })

  it('dado estragado ou estranho no aparelho não quebra a tela', () => {
    expect(rememberedEstablishment('x', memoryStorage({ [LAST_ESTABLISHMENT_KEY]: '{oops' }))).toBeNull()
    expect(rememberedEstablishment('x', memoryStorage({ [LAST_ESTABLISHMENT_KEY]: '{"slug":"x","name":42}' }))).toBeNull()
    expect(rememberedEstablishment('x', null)).toBeNull()
  })

  it('só carrega logo de endereço https ou do próprio app', () => {
    const storage = memoryStorage({
      [LAST_ESTABLISHMENT_KEY]: JSON.stringify({ slug: 'x', name: 'X', logoUrl: 'javascript:alert(1)' }),
    })
    expect(rememberedEstablishment('x', storage)?.logoUrl).toBeNull()
    rememberEstablishment({ slug: 'x', name: 'X', logoUrl: '//outro-site.com/a.png' }, storage)
    expect(rememberedEstablishment('x', storage)?.logoUrl).toBeNull()
  })
})
