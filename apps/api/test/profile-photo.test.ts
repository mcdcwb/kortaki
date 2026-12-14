import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { api, bearer, createClient, TINY_PNG } from './helpers.js'

/** Path on disk of an uploaded image, from its URL. */
const fileOf = (url: string) => path.join(process.env.UPLOADS_DIR!, path.basename(url))

describe('foto de perfil', () => {
  it('começa sem foto, envia, troca e remove (apagando o arquivo antigo)', async () => {
    const { token, user } = await createClient()
    expect(user.avatarUrl).toBeNull()

    const first = await api().post('/auth/me/avatar').set(bearer(token)).attach('image', TINY_PNG, 'eu.png').expect(200)
    const firstUrl: string = first.body.user.avatarUrl
    expect(firstUrl).toMatch(/^http:\/\/localhost:3333\/uploads\/.+\.png$/)
    expect(existsSync(fileOf(firstUrl))).toBe(true)

    // Comes with the user's data when the app opens
    const me = await api().get('/auth/me').set(bearer(token)).expect(200)
    expect(me.body.user.avatarUrl).toBe(firstUrl)

    const second = await api().post('/auth/me/avatar').set(bearer(token)).attach('image', TINY_PNG, 'eu.png').expect(200)
    const secondUrl: string = second.body.user.avatarUrl
    expect(secondUrl).not.toBe(firstUrl)
    expect(existsSync(fileOf(firstUrl))).toBe(false)

    const removed = await api().delete('/auth/me/avatar').set(bearer(token)).expect(200)
    expect(removed.body.user.avatarUrl).toBeNull()
    expect(existsSync(fileOf(secondUrl))).toBe(false)
  })

  it('recusa arquivo que não é imagem e envio sem arquivo', async () => {
    const { token } = await createClient()

    const fake = await api()
      .post('/auth/me/avatar')
      .set(bearer(token))
      .attach('image', Buffer.from('não sou uma foto'), 'falso.png')
      .expect(400)
    expect(fake.body.message).toBe('Envie uma imagem JPG, PNG ou WebP')

    await api().post('/auth/me/avatar').set(bearer(token)).expect(400)
  })

  it('recusa imagem maior que 2 MB', async () => {
    const { token } = await createClient()
    const big = Buffer.concat([TINY_PNG, Buffer.alloc(2 * 1024 * 1024)])
    await api().post('/auth/me/avatar').set(bearer(token)).attach('image', big, 'grande.png').expect(413)
  })

  it('recusa quem não está logado', async () => {
    await api().post('/auth/me/avatar').attach('image', TINY_PNG, 'eu.png').expect(401)
    await api().delete('/auth/me/avatar').expect(401)
  })
})
