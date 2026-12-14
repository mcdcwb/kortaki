import { describe, expect, it } from 'vitest'
import { normalizeFacebook, normalizeInstagram, normalizeTiktok, normalizeWebsite } from '../src/lib/social.js'

describe('redes sociais: o que o dono cola vira só o usuário', () => {
  it('Instagram', () => {
    expect(normalizeInstagram('@barbeariadoze')).toBe('barbeariadoze')
    expect(normalizeInstagram('BarbeariaDoZe')).toBe('barbeariadoze')
    expect(normalizeInstagram('instagram.com/barbeariadoze')).toBe('barbeariadoze')
    expect(normalizeInstagram('https://www.instagram.com/barbearia.do_ze/reels/')).toBe('barbearia.do_ze')
    expect(normalizeInstagram('https://instagram.com/barbeariadoze?igsh=abc')).toBe('barbeariadoze')
    expect(normalizeInstagram('nome com espaço')).toBeNull()
    expect(normalizeInstagram('https://site-estranho.com/barbeariadoze')).toBeNull()
  })

  it('TikTok', () => {
    expect(normalizeTiktok('@barbeariadoze')).toBe('barbeariadoze')
    expect(normalizeTiktok('https://www.tiktok.com/@barbeariadoze?lang=pt-BR')).toBe('barbeariadoze')
    expect(normalizeTiktok('@x')).toBeNull() // at least 2 characters
  })

  it('Facebook', () => {
    expect(normalizeFacebook('barbeariadoze')).toBe('barbeariadoze')
    expect(normalizeFacebook('https://m.facebook.com/Barbearia.Do.Ze/')).toBe('Barbearia.Do.Ze')
    expect(normalizeFacebook('fb.com/barbeariadoze')).toBe('barbeariadoze')
    expect(normalizeFacebook('https://www.facebook.com/profile.php?id=100012345678')).toBe('profile.php?id=100012345678')
    expect(normalizeFacebook('https://www.facebook.com/profile.php')).toBeNull()
    expect(normalizeFacebook('https://site-estranho.com/pagina')).toBeNull()
  })

  it('site', () => {
    expect(normalizeWebsite('barbeariadoze.com.br')).toBe('https://barbeariadoze.com.br')
    expect(normalizeWebsite('http://barbeariadoze.com.br/')).toBe('http://barbeariadoze.com.br')
    expect(normalizeWebsite('https://www.barbeariadoze.com.br/agenda?x=1')).toBe('https://www.barbeariadoze.com.br/agenda?x=1')
    expect(normalizeWebsite('javascript:alert(1)')).toBeNull()
    expect(normalizeWebsite('ftp://barbeariadoze.com.br')).toBeNull()
    expect(normalizeWebsite('localhost')).toBeNull()
    expect(normalizeWebsite('meu site')).toBeNull()
  })
})
