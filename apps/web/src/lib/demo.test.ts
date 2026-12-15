import { describe, expect, it } from 'vitest'
import { DEMO_ONLY_MESSAGE, demoBlockedAt } from './demo'

describe('contas demo só usam a Barbearia Demonstrativa', () => {
  it('conta demo em outro estabelecimento: bloqueada', () => {
    expect(demoBlockedAt('cliente@kortaki.demo', 'barbearia-do-ze')).toBe(true)
    expect(DEMO_ONLY_MESSAGE).toBe('Conta de demonstração: agende na Barbearia Demonstrativa')
  })

  it('conta demo na própria demo, ou conta normal: liberada', () => {
    expect(demoBlockedAt('cliente@kortaki.demo', 'barbearia-demo')).toBe(false)
    expect(demoBlockedAt('ana@gmail.com', 'barbearia-do-ze')).toBe(false)
    expect(demoBlockedAt(undefined, 'barbearia-do-ze')).toBe(false)
  })
})
