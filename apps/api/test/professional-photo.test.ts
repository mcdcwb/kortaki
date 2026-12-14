import { existsSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, bearer, book, createBusinessWithTeam, createClient, createOwner, TINY_PNG } from './helpers.js'

// "Agora" é segunda-feira, 07/12/2026, 10:00 em São Paulo
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T13:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

const TOMORROW = '2026-12-08'

/** Path on disk of an uploaded image, from its URL. */
const fileOf = (url: string) => path.join(process.env.UPLOADS_DIR!, path.basename(url))

async function createProfessional(token: string, name = 'Zé') {
  const res = await api().post('/owner/professionals').set(bearer(token)).send({ name }).expect(201)
  return res.body.professional as { id: string; avatarUrl: string | null }
}

const sendPhoto = (token: string, id: string) =>
  api().post(`/owner/professionals/${id}/avatar`).set(bearer(token)).attach('image', TINY_PNG, 'ze.png')

describe('foto do profissional', () => {
  it('começa sem foto, envia, troca e remove (apagando o arquivo antigo)', async () => {
    const { token } = await createOwner()
    const ze = await createProfessional(token)
    expect(ze.avatarUrl).toBeNull()

    const first = await sendPhoto(token, ze.id).expect(200)
    const firstUrl: string = first.body.professional.avatarUrl
    expect(firstUrl).toMatch(/^http:\/\/localhost:3333\/uploads\/.+\.png$/)
    expect(existsSync(fileOf(firstUrl))).toBe(true)

    // Comes in the Equipe list
    const list = await api().get('/owner/professionals').set(bearer(token)).expect(200)
    expect(list.body.professionals[0].avatarUrl).toBe(firstUrl)

    const second = await sendPhoto(token, ze.id).expect(200)
    const secondUrl: string = second.body.professional.avatarUrl
    expect(secondUrl).not.toBe(firstUrl)
    expect(existsSync(fileOf(firstUrl))).toBe(false)

    const removed = await api().delete(`/owner/professionals/${ze.id}/avatar`).set(bearer(token)).expect(200)
    expect(removed.body.professional.avatarUrl).toBeNull()
    expect(existsSync(fileOf(secondUrl))).toBe(false)
  })

  it('aparece na página de agendar, nos agendamentos do cliente e na agenda do dono', async () => {
    const biz = await createBusinessWithTeam()
    const photo = (await sendPhoto(biz.token, biz.ze).expect(200)).body.professional.avatarUrl as string

    const page = await api().get(`/public/establishments/${biz.slug}`).expect(200)
    const pros = page.body.professionals as { name: string; avatarUrl: string | null }[]
    expect(pros.find((p) => p.name === 'Zé')?.avatarUrl).toBe(photo)
    expect(pros.find((p) => p.name === 'Ana')?.avatarUrl).toBeNull() // no photo = initial on screen

    const client = await createClient()
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '09:00' }).expect(201)

    const mine = await api().get('/appointments').set(bearer(client.token)).expect(200)
    expect(mine.body.upcoming[0].professional).toMatchObject({ name: 'Zé', avatarUrl: photo })

    const agenda = await api().get('/owner/appointments').query({ date: TOMORROW }).set(biz.auth).expect(200)
    expect(agenda.body.appointments[0].professional).toMatchObject({ name: 'Zé', avatarUrl: photo })
  })

  it('excluir o profissional apaga a foto dele', async () => {
    const { token } = await createOwner()
    const ze = await createProfessional(token)
    const url = (await sendPhoto(token, ze.id).expect(200)).body.professional.avatarUrl as string

    await api().delete(`/owner/professionals/${ze.id}`).set(bearer(token)).expect(204)
    expect(existsSync(fileOf(url))).toBe(false)
  })

  it('quem não pode ser excluído (tem agendamento) mantém a foto', async () => {
    const biz = await createBusinessWithTeam()
    const url = (await sendPhoto(biz.token, biz.ze).expect(200)).body.professional.avatarUrl as string
    const client = await createClient()
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '09:00' }).expect(201)

    await api().delete(`/owner/professionals/${biz.ze}`).set(biz.auth).expect(409)
    expect(existsSync(fileOf(url))).toBe(true)
  })

  it('recusa arquivo que não é imagem e envio sem arquivo', async () => {
    const { token } = await createOwner()
    const ze = await createProfessional(token)

    const fake = await api()
      .post(`/owner/professionals/${ze.id}/avatar`)
      .set(bearer(token))
      .attach('image', Buffer.from('não sou uma foto'), 'falso.png')
      .expect(400)
    expect(fake.body.message).toBe('Envie uma imagem JPG, PNG ou WebP')

    await api().post(`/owner/professionals/${ze.id}/avatar`).set(bearer(token)).expect(400)
  })

  it('um dono não troca nem remove a foto do profissional de outro', async () => {
    const ownerA = await createOwner('Barbearia A')
    const ownerB = await createOwner('Barbearia B')
    const ze = await createProfessional(ownerA.token)
    const url = (await sendPhoto(ownerA.token, ze.id).expect(200)).body.professional.avatarUrl as string

    await sendPhoto(ownerB.token, ze.id).expect(404)
    await api().delete(`/owner/professionals/${ze.id}/avatar`).set(bearer(ownerB.token)).expect(404)

    const still = await api().get(`/owner/professionals/${ze.id}`).set(bearer(ownerA.token)).expect(200)
    expect(still.body.professional.avatarUrl).toBe(url)
    expect(existsSync(fileOf(url))).toBe(true)
  })

  it('cliente e visitante não enviam foto de profissional', async () => {
    const { token } = await createOwner()
    const ze = await createProfessional(token)
    const client = await createClient()

    await sendPhoto(client.token, ze.id).expect(403)
    await api().post(`/owner/professionals/${ze.id}/avatar`).attach('image', TINY_PNG, 'ze.png').expect(401)
  })
})
