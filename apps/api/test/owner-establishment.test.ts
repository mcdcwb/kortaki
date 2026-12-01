import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { api, bearer, createOwner, TINY_PNG } from './helpers.js'

/** Path on disk of an uploaded image, from its URL. */
const fileOf = (url: string) => path.join(process.env.UPLOADS_DIR!, path.basename(url))

describe('dados do estabelecimento', () => {
  it('edita os dados e limpa campos enviados vazios', async () => {
    const { token } = await createOwner()

    const res = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({
        name: 'Barbearia Nova',
        description: 'Cortes e barba',
        phone: '(41) 3333-4444',
        address: 'Rua das Flores, 100',
        city: 'Curitiba',
        state: 'pr',
        zipCode: '80000-000',
      })
      .expect(200)

    expect(res.body.establishment).toMatchObject({
      name: 'Barbearia Nova',
      phone: '4133334444',
      state: 'PR',
      zipCode: '80000000',
    })

    const cleared = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({ description: '', phone: '' })
      .expect(200)

    expect(cleared.body.establishment.description).toBeNull()
    expect(cleared.body.establishment.phone).toBeNull()
    expect(cleared.body.establishment.city).toBe('Curitiba') // not sent = unchanged
  })

  it('valida UF, CEP e telefone', async () => {
    const { token } = await createOwner()
    const res = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({ state: 'Paraná', zipCode: '123', phone: '99' })
      .expect(400)

    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['phone', 'state', 'zipCode'])
  })

  it('mostra quantos serviços, profissionais e horários já existem', async () => {
    const { token } = await createOwner()
    const res = await api().get('/owner/establishment').set(bearer(token)).expect(200)

    expect(res.body.setup).toEqual({ services: 0, professionals: 0, businessHours: 0 })
  })
})

describe('link (slug)', () => {
  it('troca o link', async () => {
    const { token } = await createOwner()
    const res = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({ slug: 'Ze-Cortes' })
      .expect(200)

    expect(res.body.establishment.slug).toBe('ze-cortes')
  })

  it('recusa formato inválido e nome reservado', async () => {
    const { token } = await createOwner()

    const invalid = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({ slug: 'zé cortes!' })
      .expect(400)
    expect(invalid.body.fieldErrors.slug).toBeDefined()

    const reserved = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({ slug: 'painel' })
      .expect(400)
    expect(reserved.body.fieldErrors.slug).toBe('Este link não está disponível')
  })

  it('recusa link de outro estabelecimento', async () => {
    await createOwner('Barbearia Um')
    const { token } = await createOwner('Barbearia Dois')

    const res = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({ slug: 'barbearia-um' })
      .expect(409)
    expect(res.body.fieldErrors.slug).toBe('Este link já está em uso')
  })

  it('aceita manter o próprio link', async () => {
    const { token } = await createOwner('Barbearia Um')
    await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({ slug: 'barbearia-um' })
      .expect(200)
  })
})

describe('logo e capa', () => {
  it('envia, troca e remove o logo (apagando o arquivo antigo)', async () => {
    const { token } = await createOwner()

    const first = await api()
      .post('/owner/establishment/logo')
      .set(bearer(token))
      .attach('image', TINY_PNG, 'logo.png')
      .expect(200)
    const firstUrl: string = first.body.establishment.logoUrl
    expect(firstUrl).toMatch(/^http:\/\/localhost:3333\/uploads\/.+\.png$/)
    expect(existsSync(fileOf(firstUrl))).toBe(true)

    // The image can be downloaded
    const download = await api().get(new URL(firstUrl).pathname).expect(200)
    expect(download.headers['x-content-type-options']).toBe('nosniff')

    const second = await api()
      .post('/owner/establishment/logo')
      .set(bearer(token))
      .attach('image', TINY_PNG, 'logo.png')
      .expect(200)
    const secondUrl: string = second.body.establishment.logoUrl
    expect(existsSync(fileOf(firstUrl))).toBe(false)

    const removed = await api().delete('/owner/establishment/logo').set(bearer(token)).expect(200)
    expect(removed.body.establishment.logoUrl).toBeNull()
    expect(existsSync(fileOf(secondUrl))).toBe(false)
  })

  it('envia a capa', async () => {
    const { token } = await createOwner()
    const res = await api()
      .post('/owner/establishment/cover')
      .set(bearer(token))
      .attach('image', TINY_PNG, 'capa.png')
      .expect(200)

    expect(res.body.establishment.coverUrl).toMatch(/\.png$/)
    expect(res.body.establishment.logoUrl).toBeNull()
  })

  it('recusa arquivo que não é imagem, mesmo com nome .png', async () => {
    const { token } = await createOwner()
    const res = await api()
      .post('/owner/establishment/logo')
      .set(bearer(token))
      .attach('image', Buffer.from('<script>alert(1)</script>'), 'falso.png')
      .expect(400)

    expect(res.body.message).toBe('Envie uma imagem JPG, PNG ou WebP')
  })

  it('recusa imagem maior que 2 MB', async () => {
    const { token } = await createOwner()
    const big = Buffer.concat([TINY_PNG, Buffer.alloc(2 * 1024 * 1024)])

    await api()
      .post('/owner/establishment/logo')
      .set(bearer(token))
      .attach('image', big, 'grande.png')
      .expect(413)
  })

  it('recusa envio sem arquivo', async () => {
    const { token } = await createOwner()
    await api().post('/owner/establishment/logo').set(bearer(token)).expect(400)
  })
})
