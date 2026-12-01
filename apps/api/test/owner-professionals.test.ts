import { describe, expect, it } from 'vitest'
import { api, bearer, createOwner } from './helpers.js'

async function createService(token: string, name: string) {
  const res = await api()
    .post('/owner/services')
    .set(bearer(token))
    .send({ name, priceCents: 3000, durationMinutes: 30 })
    .expect(201)
  return res.body.service.id as string
}

const namesOf = (services: { name: string }[]) => services.map((s) => s.name)

describe('profissionais', () => {
  it('cria com os serviços escolhidos', async () => {
    const { token } = await createOwner()
    const corte = await createService(token, 'Corte')
    const barba = await createService(token, 'Barba')

    const res = await api()
      .post('/owner/professionals')
      .set(bearer(token))
      .send({ name: 'Zé', phone: '(41) 99999-1111', serviceIds: [corte, barba, corte] })
      .expect(201)

    expect(res.body.professional).toMatchObject({ name: 'Zé', phone: '41999991111', active: true })
    expect(namesOf(res.body.professional.services)).toEqual(['Barba', 'Corte'])

    // The service now counts this professional
    const service = await api().get(`/owner/services/${corte}`).set(bearer(token)).expect(200)
    expect(service.body.service.professionalCount).toBe(1)
  })

  it('troca os serviços, edita e desativa', async () => {
    const { token } = await createOwner()
    const corte = await createService(token, 'Corte')
    const barba = await createService(token, 'Barba')

    const created = await api()
      .post('/owner/professionals')
      .set(bearer(token))
      .send({ name: 'Zé', serviceIds: [corte] })
      .expect(201)
    const id = created.body.professional.id

    const edited = await api()
      .patch(`/owner/professionals/${id}`)
      .set(bearer(token))
      .send({ name: 'Zé Silva', serviceIds: [barba] })
      .expect(200)
    expect(edited.body.professional.name).toBe('Zé Silva')
    expect(namesOf(edited.body.professional.services)).toEqual(['Barba'])

    // Not sending serviceIds keeps the current services
    const deactivated = await api()
      .patch(`/owner/professionals/${id}`)
      .set(bearer(token))
      .send({ active: false })
      .expect(200)
    expect(deactivated.body.professional.active).toBe(false)
    expect(namesOf(deactivated.body.professional.services)).toEqual(['Barba'])
  })

  it('pode ser criado sem serviços', async () => {
    const { token } = await createOwner()
    const res = await api().post('/owner/professionals').set(bearer(token)).send({ name: 'Ana' }).expect(201)
    expect(res.body.professional.services).toEqual([])
  })

  it('não aceita serviço de outro estabelecimento', async () => {
    const ownerA = await createOwner('Barbearia A')
    const ownerB = await createOwner('Barbearia B')
    const serviceOfA = await createService(ownerA.token, 'Corte')

    const res = await api()
      .post('/owner/professionals')
      .set(bearer(ownerB.token))
      .send({ name: 'Intruso', serviceIds: [serviceOfA] })
      .expect(400)
    expect(res.body.fieldErrors.serviceIds).toBeDefined()
  })

  it('um dono não vê nem edita profissional de outro', async () => {
    const ownerA = await createOwner('Barbearia A')
    const ownerB = await createOwner('Barbearia B')
    const created = await api()
      .post('/owner/professionals')
      .set(bearer(ownerA.token))
      .send({ name: 'Zé' })
      .expect(201)
    const id = created.body.professional.id

    await api().get(`/owner/professionals/${id}`).set(bearer(ownerB.token)).expect(404)
    await api()
      .patch(`/owner/professionals/${id}`)
      .set(bearer(ownerB.token))
      .send({ active: false })
      .expect(404)

    const listB = await api().get('/owner/professionals').set(bearer(ownerB.token)).expect(200)
    expect(listB.body.professionals).toHaveLength(0)
  })
})
