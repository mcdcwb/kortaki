import { describe, expect, it } from 'vitest'
import { manifestIcons, squareLogoUrl } from '../src/lib/app-manifest.js'
import { prisma } from '../src/lib/prisma.js'
import { api, createOwner } from './helpers.js'

const CLOUDINARY_LOGO = 'https://res.cloudinary.com/minha-nuvem/image/upload/v1712/kortaki/abc.webp'

describe('app instalável de cada estabelecimento', () => {
  it('logo no Cloudinary vira ícone quadrado de 192 e 512', () => {
    expect(squareLogoUrl(CLOUDINARY_LOGO, 192)).toBe(
      'https://res.cloudinary.com/minha-nuvem/image/upload/c_fill,g_center,w_192,h_192,f_png/v1712/kortaki/abc.webp',
    )
    expect(manifestIcons(CLOUDINARY_LOGO).map((i) => i.sizes)).toEqual(['192x192', '512x512'])
  })

  it('sem logo (ou logo fora do Cloudinary) usa o K do Kortakí', () => {
    expect(manifestIcons(null)[0].src).toBe('/pwa-192x192.png')
    expect(manifestIcons('http://localhost:3333/uploads/x.png')[0].src).toBe('/pwa-192x192.png')
  })

  it('manifesto com nome, ícone e página do estabelecimento', async () => {
    const { user } = await createOwner('Salão da Ana')
    const establishment = await prisma.establishment.update({
      where: { ownerId: user.id },
      data: { logoUrl: CLOUDINARY_LOGO },
    })

    const res = await api().get(`/public/establishments/${establishment.slug}/manifest`).expect(200)
    expect(res.headers['content-type']).toContain('application/manifest+json')
    const manifest = JSON.parse(res.text)
    expect(manifest).toMatchObject({
      id: `/${establishment.slug}`,
      name: 'Salão da Ana',
      short_name: 'Salão da Ana',
      start_url: `/${establishment.slug}`,
      scope: `/${establishment.slug}`,
      display: 'standalone',
    })
    expect(manifest.icons[1].src).toContain('w_512,h_512')
  })

  it('estabelecimento que não existe dá 404', async () => {
    await api().get('/public/establishments/nao-existe/manifest').expect(404)
  })
})
