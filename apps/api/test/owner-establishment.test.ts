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
        zipCode: '80000-000',
        street: 'Rua das Flores',
        number: '100',
        neighborhood: 'Centro',
        city: 'Curitiba',
        state: 'pr',
      })
      .expect(200)

    expect(res.body.establishment).toMatchObject({
      name: 'Barbearia Nova',
      street: 'Rua das Flores',
      number: '100',
      complement: null,
      state: 'PR',
      zipCode: '80000000',
    })

    const cleared = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({ description: '' })
      .expect(200)

    expect(cleared.body.establishment.description).toBeNull()
    expect(cleared.body.establishment.city).toBe('Curitiba') // not sent = unchanged
  })

  it('valida UF e CEP', async () => {
    const { token } = await createOwner()
    const res = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({ zipCode: '123', street: 'Rua das Flores', number: '100', neighborhood: 'Centro', city: 'Curitiba', state: 'Paraná' })
      .expect(400)

    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['state', 'zipCode'])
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

describe('contatos', () => {
  const patch = (token: string, body: object) => api().patch('/owner/establishment').set(bearer(token)).send(body)

  it('salva até 2 números (fixo e celular com WhatsApp), na ordem enviada', async () => {
    const { token } = await createOwner()

    const res = await patch(token, {
      contacts: [
        { phone: '(41) 3333-4444', type: 'LANDLINE' },
        { phone: '(41) 99999-8888', type: 'MOBILE', whatsapp: true },
      ],
    }).expect(200)

    expect(res.body.establishment.contacts).toEqual([
      { phone: '4133334444', type: 'LANDLINE', whatsapp: false },
      { phone: '41999998888', type: 'MOBILE', whatsapp: true },
    ])

    // Not sent = unchanged; trocar a ordem funciona
    await patch(token, { name: 'Outro nome' }).expect(200)
    const swapped = await patch(token, {
      contacts: [
        { phone: '41999998888', type: 'MOBILE', whatsapp: true },
        { phone: '4133334444', type: 'LANDLINE' },
      ],
    }).expect(200)
    expect(swapped.body.establishment.contacts.map((c: { type: string }) => c.type)).toEqual(['MOBILE', 'LANDLINE'])

    // [] removes all
    const cleared = await patch(token, { contacts: [] }).expect(200)
    expect(cleared.body.establishment.contacts).toEqual([])
  })

  it('telefone fixo também pode ser WhatsApp', async () => {
    const { token } = await createOwner()
    const res = await patch(token, {
      contacts: [
        { phone: '(41) 3333-4444', type: 'LANDLINE', whatsapp: true },
        { phone: '(41) 99999-8888', type: 'MOBILE', whatsapp: false },
      ],
    }).expect(200)
    expect(res.body.establishment.contacts).toEqual([
      { phone: '4133334444', type: 'LANDLINE', whatsapp: true },
      { phone: '41999998888', type: 'MOBILE', whatsapp: false },
    ])

    // The public page shows the landline as WhatsApp too
    const pub = await api().get(`/public/establishments/${res.body.establishment.slug}`).expect(200)
    expect(pub.body.establishment.contacts[0]).toEqual({ phone: '4133334444', type: 'LANDLINE', whatsapp: true })

    // Unchecking it is saved as well
    const off = await patch(token, { contacts: [{ phone: '4133334444', type: 'LANDLINE', whatsapp: false }] }).expect(200)
    expect(off.body.establishment.contacts[0].whatsapp).toBe(false)
  })

  it('valida o número conforme o tipo', async () => {
    const { token } = await createOwner()

    const res = await patch(token, {
      contacts: [
        { phone: '41999998888', type: 'LANDLINE' }, // celular marcado como fixo
        { phone: '4133334444', type: 'MOBILE' }, // fixo marcado como celular
      ],
    }).expect(400)
    expect(res.body.fieldErrors).toEqual({
      'contacts.0.phone': 'Telefone fixo inválido. Informe DDD + 8 números',
      'contacts.1.phone': 'Celular inválido. Informe DDD + 9 números',
    })

    const empty = await patch(token, { contacts: [{ phone: '', type: 'MOBILE' }] }).expect(400)
    expect(empty.body.fieldErrors).toEqual({ 'contacts.0.phone': 'Informe o número' })

    const noType = await patch(token, { contacts: [{ phone: '41999998888' }] }).expect(400)
    expect(noType.body.fieldErrors).toEqual({ 'contacts.0.type': 'Escolha fixo ou celular' })
  })

  it('no máximo 2 números, sem repetir', async () => {
    const { token } = await createOwner()
    const mobile = { phone: '41999998888', type: 'MOBILE' }

    const three = await patch(token, { contacts: [mobile, { ...mobile, phone: '41999997777' }, { ...mobile, phone: '41999996666' }] }).expect(400)
    expect(three.body.fieldErrors).toEqual({ contacts: 'Informe no máximo 2 números' })

    const repeated = await patch(token, { contacts: [mobile, mobile] }).expect(400)
    expect(repeated.body.fieldErrors).toEqual({ 'contacts.1.phone': 'Este número já foi informado' })
  })
})

describe('redes sociais', () => {
  const patch = (token: string, body: object) => api().patch('/owner/establishment').set(bearer(token)).send(body)

  it('aceita @usuario ou o link e guarda só o usuário; limpa com vazio', async () => {
    const { token } = await createOwner()

    const res = await patch(token, {
      instagram: 'https://www.instagram.com/Barbearia.Do_Ze/?hl=pt-br',
      facebook: '@barbeariadoze',
      tiktok: 'tiktok.com/@barbeariadoze',
      website: 'barbeariadoze.com.br',
    }).expect(200)

    expect(res.body.establishment).toMatchObject({
      instagram: 'barbearia.do_ze',
      facebook: 'barbeariadoze',
      tiktok: 'barbeariadoze',
      website: 'https://barbeariadoze.com.br',
    })

    const cleared = await patch(token, { instagram: '', website: '' }).expect(200)
    expect(cleared.body.establishment).toMatchObject({ instagram: null, website: null, tiktok: 'barbeariadoze' })
  })

  it('recusa valores inválidos', async () => {
    const { token } = await createOwner()
    const res = await patch(token, {
      instagram: 'nome com espaço',
      facebook: 'https://site-estranho.com/pagina',
      tiktok: '@x',
      website: 'javascript:alert(1)',
    }).expect(400)

    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['facebook', 'instagram', 'tiktok', 'website'])
  })
})

describe('página pública com contatos e redes', () => {
  it('mostra os contatos na ordem e as redes cadastradas', async () => {
    const { token } = await createOwner()
    const saved = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({
        contacts: [
          { phone: '41999998888', type: 'MOBILE', whatsapp: true },
          { phone: '4133334444', type: 'LANDLINE' },
        ],
        instagram: '@barbeariadoze',
      })
      .expect(200)

    const page = await api().get(`/public/establishments/${saved.body.establishment.slug}`).expect(200)
    expect(page.body.establishment.contacts).toEqual([
      { phone: '41999998888', type: 'MOBILE', whatsapp: true },
      { phone: '4133334444', type: 'LANDLINE', whatsapp: false },
    ])
    expect(page.body.establishment).toMatchObject({ instagram: 'barbeariadoze', facebook: null, tiktok: null, website: null })
    expect(page.body.establishment.phone).toBeUndefined()
  })
})
