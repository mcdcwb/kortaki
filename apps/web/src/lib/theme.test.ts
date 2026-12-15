import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyTheme, readThemeChoice, resolveTheme, THEME_BAR_COLOR, THEME_KEY } from './theme'

/** Just enough of a page for applyTheme (the tests run without a browser). */
function fakeDocument() {
  const classes = new Set<string>()
  const metas: Record<string, string> = { 'theme-color': '', 'color-scheme': '' }
  const doc = {
    documentElement: {
      classList: { toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)) },
      style: { colorScheme: '' },
    },
    querySelector: (selector: string) => {
      const name = /name="([^"]+)"/.exec(selector)?.[1] ?? ''
      return name in metas ? { setAttribute: (_: string, value: string) => (metas[name] = value) } : null
    },
  }
  return { doc: doc as unknown as Document, classes, metas, style: doc.documentElement.style }
}

function fakeStorage(saved: string | null) {
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === THEME_KEY ? saved : null) })
}
afterEach(() => vi.unstubAllGlobals())

describe('tema claro e escuro', () => {
  it('"Automático" segue o celular; Claro e Escuro valem sempre', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })

  it('a escolha salva no aparelho; sem nada (ou algo estranho) é "Automático"', () => {
    fakeStorage('dark')
    expect(readThemeChoice()).toBe('dark')
    fakeStorage('light')
    expect(readThemeChoice()).toBe('light')
    fakeStorage(null)
    expect(readThemeChoice()).toBe('system')
    fakeStorage('roxo')
    expect(readThemeChoice()).toBe('system')
  })

  it('aplica a classe, o color-scheme e a cor da barra do celular', () => {
    const page = fakeDocument()
    applyTheme('dark', page.doc)
    expect(page.classes.has('dark')).toBe(true)
    expect(page.style.colorScheme).toBe('dark')
    expect(page.metas['theme-color']).toBe(THEME_BAR_COLOR.dark)
    expect(page.metas['color-scheme']).toBe('dark')

    applyTheme('light', page.doc)
    expect(page.classes.has('dark')).toBe(false)
    expect(page.style.colorScheme).toBe('light')
    expect(page.metas['theme-color']).toBe(THEME_BAR_COLOR.light)
  })

  it('o script do index.html (antes do primeiro desenho) usa a mesma chave e as mesmas cores', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf-8')
    expect(html).toContain(`localStorage.getItem('${THEME_KEY}')`)
    expect(html).toContain(`'${THEME_BAR_COLOR.dark}'`)
    expect(html).toContain(`'${THEME_BAR_COLOR.light}'`)
    expect(html).toContain('prefers-color-scheme: dark')
  })
})
