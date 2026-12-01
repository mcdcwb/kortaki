import { describe, expect, it } from 'vitest'
import { api, bearer, createOwner } from './helpers.js'

const corte = { name: 'Corte', priceCents: 4000, durationMinutes: 30 }

async function createService(token: string, data: object = corte) {
  const res = await api().post('/owner/services').set(bearer(token)).send(data).expect(201)
  return res.body.service
}

describe('serviços', () => {
  it('cria, lista e edita', async () => {
    const { token } = await createOwner()
    const service = await createService(token)

    expect(service).toMatchObject({ ...corte, active: true, description: null, professionalCount: 0 })

    const edited = await api()
      .patch(`/owner/services/${service.id}`)
      .set(bearer(token))
      .send({ priceCents: 4500, description: 'Com lavagem' })
      .expect(200)
    expect(edited.body.service).toMatchObject({ name: 'Corte', priceCents: 4500, description: 'Com lavagem' })

    const list = await api().get('/owner/services').set(bearer(token)).expect(200)
    expect(list.body.services).toHaveLength(1)

    const one = await api().get(`/owner/services/${service.id}`).set(bearer(token)).expect(200)
    expect(one.body.service.priceCents).toBe(4500)
  })

  it('desativa e reativa; desativados ficam no fim da lista', async () => {
    const { token } = await createOwner()
    const barba = await createService(token, { name: 'Barba', priceCents: 3000, durationMinutes: 20 })
    await createService(token, corte)

    await api().patch(`/owner/services/${barba.id}`).set(bearer(token)).send({ active: false }).expect(200)

    const list = await api().get('/owner/services').set(bearer(token)).expect(200)
    expect(list.body.services.map((s: { name: string }) => s.name)).toEqual(['Corte', 'Barba'])
    expect(list.body.services[1].active).toBe(false)

    await api().patch(`/owner/services/${barba.id}`).set(bearer(token)).send({ active: true }).expect(200)
  })

  it('valida nome, preço e duração', async () => {
    const { token } = await createOwner()
    const res = await api()
      .post('/owner/services')
      .set(bearer(token))
      .send({ name: '', priceCents: -1, durationMinutes: 2 })
      .expect(400)

    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['durationMinutes', 'name', 'priceCents'])
  })

  it('um dono não vê nem edita serviço de outro', async () => {
    const ownerA = await createOwner('Barbearia A')
    const ownerB = await createOwner('Barbearia B')
    const service = await createService(ownerA.token)

    await api().get(`/owner/services/${service.id}`).set(bearer(ownerB.token)).expect(404)
    await api()
      .patch(`/owner/services/${service.id}`)
      .set(bearer(ownerB.token))
      .send({ priceCents: 1 })
      .expect(404)

    const listB = await api().get('/owner/services').set(bearer(ownerB.token)).expect(200)
    expect(listB.body.services).toHaveLength(0)

    const stillA = await api().get(`/owner/services/${service.id}`).set(bearer(ownerA.token)).expect(200)
    expect(stillA.body.service.priceCents).toBe(4000)
  })
})
