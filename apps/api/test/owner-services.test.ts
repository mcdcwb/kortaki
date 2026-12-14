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

    expect(service).toMatchObject({ ...corte, active: true, description: null, professionalCount: 0, professionalIds: [] })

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

  describe('profissionais que fazem o serviço', () => {
    async function createProfessional(token: string, name: string) {
      const res = await api().post('/owner/professionals').set(bearer(token)).send({ name }).expect(201)
      return res.body.professional as { id: string }
    }

    const professionalServices = async (token: string, id: string) => {
      const res = await api().get(`/owner/professionals/${id}`).set(bearer(token)).expect(200)
      return res.body.professional.services.map((s: { name: string }) => s.name)
    }

    it('cria com os profissionais escolhidos e aparece no cadastro de cada um', async () => {
      const { token } = await createOwner()
      const joao = await createProfessional(token, 'João')
      const maria = await createProfessional(token, 'Maria')

      const service = await createService(token, { ...corte, professionalIds: [joao.id, joao.id] })
      expect(service.professionalIds).toEqual([joao.id]) // repeated id counted once
      expect(service.professionalCount).toBe(1)

      expect(await professionalServices(token, joao.id)).toEqual(['Corte'])
      expect(await professionalServices(token, maria.id)).toEqual([])
    })

    it('editar troca a lista; sem enviar a lista, nada muda', async () => {
      const { token } = await createOwner()
      const joao = await createProfessional(token, 'João')
      const maria = await createProfessional(token, 'Maria')
      const service = await createService(token, { ...corte, professionalIds: [joao.id] })

      const swapped = await api()
        .patch(`/owner/services/${service.id}`)
        .set(bearer(token))
        .send({ professionalIds: [maria.id] })
        .expect(200)
      expect(swapped.body.service.professionalIds).toEqual([maria.id])
      expect(await professionalServices(token, joao.id)).toEqual([])
      expect(await professionalServices(token, maria.id)).toEqual(['Corte'])

      // Editing only the price keeps the professionals
      const priced = await api().patch(`/owner/services/${service.id}`).set(bearer(token)).send({ priceCents: 5000 }).expect(200)
      expect(priced.body.service.professionalIds).toEqual([maria.id])

      // [] removes everyone
      const cleared = await api()
        .patch(`/owner/services/${service.id}`)
        .set(bearer(token))
        .send({ professionalIds: [] })
        .expect(200)
      expect(cleared.body.service.professionalIds).toEqual([])
      expect(await professionalServices(token, maria.id)).toEqual([])
    })

    it('marcar o serviço no cadastro do profissional aparece no serviço', async () => {
      const { token } = await createOwner()
      const service = await createService(token)
      const joao = await createProfessional(token, 'João')

      await api().patch(`/owner/professionals/${joao.id}`).set(bearer(token)).send({ serviceIds: [service.id] }).expect(200)

      const res = await api().get(`/owner/services/${service.id}`).set(bearer(token)).expect(200)
      expect(res.body.service.professionalIds).toEqual([joao.id])
    })

    it('profissional desativado continua na lista, mas não conta como ativo', async () => {
      const { token } = await createOwner()
      const joao = await createProfessional(token, 'João')
      const service = await createService(token, { ...corte, professionalIds: [joao.id] })
      await api().patch(`/owner/professionals/${joao.id}`).set(bearer(token)).send({ active: false }).expect(200)

      const res = await api().get(`/owner/services/${service.id}`).set(bearer(token)).expect(200)
      expect(res.body.service).toMatchObject({ professionalIds: [joao.id], professionalCount: 0 })
    })

    it('não aceita profissional de outro estabelecimento nem id que não existe', async () => {
      const ownerA = await createOwner('Barbearia A')
      const ownerB = await createOwner('Barbearia B')
      const fromB = await createProfessional(ownerB.token, 'Pedro')
      const joao = await createProfessional(ownerA.token, 'João')

      const created = await api()
        .post('/owner/services')
        .set(bearer(ownerA.token))
        .send({ ...corte, professionalIds: [joao.id, fromB.id] })
        .expect(400)
      expect(created.body.fieldErrors.professionalIds).toBe('Um dos profissionais escolhidos não existe')

      const service = await createService(ownerA.token, { ...corte, professionalIds: [joao.id] })
      await api()
        .patch(`/owner/services/${service.id}`)
        .set(bearer(ownerA.token))
        .send({ professionalIds: ['00000000-0000-0000-0000-000000000000'] })
        .expect(400)

      // Nothing changed, and B's professional didn't get A's service
      const still = await api().get(`/owner/services/${service.id}`).set(bearer(ownerA.token)).expect(200)
      expect(still.body.service.professionalIds).toEqual([joao.id])
      expect(await professionalServices(ownerB.token, fromB.id)).toEqual([])
      const listA = await api().get('/owner/services').set(bearer(ownerA.token)).expect(200)
      expect(listA.body.services).toHaveLength(1) // the refused create saved nothing
    })

    it('lista em formato errado é recusada', async () => {
      const { token } = await createOwner()
      const res = await api()
        .post('/owner/services')
        .set(bearer(token))
        .send({ ...corte, professionalIds: 'todos' })
        .expect(400)
      expect(res.body.fieldErrors.professionalIds).toBeDefined()
    })
  })
})
