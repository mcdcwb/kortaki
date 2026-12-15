import { describe, expect, it } from 'vitest'
import { authLink, destinationFor, safePath, switchAuthScreen } from './redirect'
import type { User } from './types'

const user = (role: User['role']): User => ({
  id: '1',
  name: 'Maria',
  email: 'maria@teste.com',
  phone: null,
  cpfMasked: '***.456.789-**',
  address: null,
  avatarUrl: null,
  role,
})
const client = user('CLIENT')
const owner = user('OWNER')

/** What the address bar has after tapping the link: the ?voltar= read back, as the screen does. */
const voltarOf = (link: string) => new URL(link, 'https://kortaki.vercel.app').searchParams.get('voltar')

describe('voltar para o estabelecimento depois de entrar ou criar conta', () => {
  it('1 e 2. da página do estabelecimento: volta para ela (criando conta ou entrando)', () => {
    for (const screen of ['/cadastro', '/entrar'] as const) {
      const link = authLink(screen, '/barbearia-machado')
      expect(link).toBe(`${screen}?voltar=%2Fbarbearia-machado`)
      expect(destinationFor(client, voltarOf(link))).toBe('/barbearia-machado')
    }
  })

  it('3. no meio do agendamento: volta para a confirmação com tudo que foi escolhido', () => {
    const confirmation = '/barbearia-machado/agendar?servicos=a1,b2&profissional=ze&dia=2026-12-20&hora=10:30'
    const link = authLink('/cadastro', confirmation)
    expect(destinationFor(client, voltarOf(link))).toBe(confirmation)
  })

  it('4. sem vir de um estabelecimento: vai para o Início', () => {
    expect(destinationFor(client, null)).toBe('/inicio')
    expect(authLink('/entrar', null)).toBe('/entrar')
  })

  it('5. dono vai para o painel, mesmo vindo de um estabelecimento', () => {
    expect(destinationFor(owner, '/barbearia-machado')).toBe('/painel')
    expect(destinationFor(owner, '/barbearia-machado/agendar?hora=10:30')).toBe('/painel')
  })

  it('6. trocar entre "Entrar" e "Criar conta" não perde o destino', () => {
    const confirmation = '/barbearia-machado/agendar?servicos=a1&profissional=qualquer&dia=2026-12-20&hora=10:30'
    const login = authLink('/entrar', confirmation)
    const signUp = switchAuthScreen('/cadastro', new URL(login, 'https://k.app').searchParams)
    const backToLogin = switchAuthScreen('/entrar', new URL(signUp, 'https://k.app').searchParams)

    expect(voltarOf(signUp)).toBe(confirmation)
    expect(voltarOf(backToLogin)).toBe(confirmation)
    expect(switchAuthScreen('/cadastro', new URLSearchParams())).toBe('/cadastro') // sem destino: continua sem
  })

  it('7. app instalado pelo link da barbearia: a página dele também volta (com âncora, ex. planos)', () => {
    expect(destinationFor(client, voltarOf(authLink('/entrar', '/barbearia-machado#planos')))).toBe(
      '/barbearia-machado#planos',
    )
  })
})

describe('segurança: só páginas do próprio Kortakí', () => {
  it('aceita caminhos do app', () => {
    expect(safePath('/barbearia-machado')).toBe('/barbearia-machado')
    expect(safePath('/x/agendar?servicos=a,b&hora=10:30')).toBe('/x/agendar?servicos=a,b&hora=10:30')
  })

  it('ignora outros sites e caminhos disfarçados, e a pessoa vai para o Início', () => {
    const attacks = [
      'https://site.com',
      'http://site.com/barbearia',
      '//site.com',
      '/\\site.com',
      '/\t/site.com', // o navegador apaga a tabulação: vira //site.com
      '/\n/site.com',
      '/\r\n/site.com',
      '\\\\site.com',
      'javascript:alert(1)',
      'barbearia-machado', // sem a barra do começo
      ' /barbearia',
      '',
    ]
    for (const path of attacks) {
      expect(safePath(path), JSON.stringify(path)).toBeNull()
      expect(destinationFor(client, path), JSON.stringify(path)).toBe('/inicio')
      expect(authLink('/entrar', path), JSON.stringify(path)).toBe('/entrar')
    }
  })
})
