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
      scope: '/',
      display: 'standalone',
    })
    expect(manifest.icons[1].src).toContain('w_512,h_512')
  })

  it('cada estabelecimento tem id próprio (dá para instalar mais de um), diferente do app geral', async () => {
    const { user: ana } = await createOwner('Salão da Ana')
    const { user: ze } = await createOwner('Barbearia do Zé')
    const slugs = await prisma.establishment.findMany({
      where: { ownerId: { in: [ana.id, ze.id] } },
      select: { slug: true },
    })
    const manifests = await Promise.all(
      slugs.map(async ({ slug }) => JSON.parse((await api().get(`/public/establishments/${slug}/manifest`)).text)),
    )
    const ids = manifests.map((m) => m.id)
    expect(new Set(ids).size).toBe(2)
    expect(ids).not.toContain('/') // id do app geral do Kortakí
    for (const m of manifests) {
      expect(m.scope).toBe('/')
      expect(m.start_url).toBe(m.id)
    }
  })

  it('estabelecimento que não existe dá 404', async () => {
    await api().get('/public/establishments/nao-existe/manifest').expect(404)
  })
})
