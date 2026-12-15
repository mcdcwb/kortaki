import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Screens use the named colors from index.css (bg-card, text-ink, ring-line...),
// never a loose palette color: that is what makes light and dark work everywhere.

const LOOSE =
  /(?<=[\s"'`{:])(?:bg|text|ring|border|divide|fill|stroke|accent|from|to|via|outline|decoration|placeholder|caret|shadow)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})(?:\/\d+)?(?![\w-])/g

/** On purpose, the same in both themes */
const ALLOWED = new Set([
  'text-white', // on the green (WhatsApp) and red solid buttons
  'bg-black/40', // dark background behind sheets
  'from-zinc-700', // placeholder cover (no photo): dark in both themes
  'to-zinc-900',
])

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
  })
}

describe('cores com nome', () => {
  it('nenhuma tela usa cor solta da paleta', () => {
    const src = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
    const found: string[] = []
    for (const file of sourceFiles(src)) {
      for (const match of readFileSync(file, 'utf-8').matchAll(LOOSE)) {
        if (!ALLOWED.has(match[0])) found.push(`${file.slice(src.length)}: ${match[0]}`)
      }
    }
    expect(found).toEqual([])
  })

  it('nenhuma cor hexadecimal solta nas telas (só em index.css e no tema)', () => {
    const src = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
    const found = sourceFiles(src)
      .filter((file) => !file.endsWith('theme.ts'))
      .filter((file) => /#[0-9a-fA-F]{6}\b/.test(readFileSync(file, 'utf-8')))
    expect(found).toEqual([])
  })
})
