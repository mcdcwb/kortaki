import { describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { api, bearer, createClient, createOwner } from './helpers.js'

/** Owner with one service and one professional who does it. */
async function setup() {
  const { token } = await createOwner()
  const service = await api()
    .post('/owner/services')
    .set(bearer(token))
    .send({ name: 'Corte', priceCents: 4000, durationMinutes: 30 })
    .expect(201)
  const professional = await api()
    .post('/owner/professionals')
    .set(bearer(token))
    .send({ name: 'Zé', serviceIds: [service.body.service.id] })
    .expect(201)

  return {
    token,
    serviceId: service.body.service.id as string,
    professionalId: professional.body.professional.id as string,
  }
}

/** Books a time directly in the database (the booking route comes later). */
async function createAppointment(token: string, serviceId: string, professionalId: string) {
  const { body } = await api().get('/owner/establishment').set(bearer(token)).expect(200)
  const client = await createClient()
  const startsAt = new Date('2030-01-10T12:00:00Z')

  await prisma.appointment.create({
    data: {
      establishmentId: body.establishment.id,
      clientId: client.user.id,
      professionalId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60_000),
      services: { create: { serviceId, position: 1, priceCents: 4000 } },
    },
  })
}

describe('excluir serviço e profissional', () => {
  it('exclui um serviço e ele some da lista do profissional', async () => {
    const { token, serviceId, professionalId } = await setup()

    await api().delete(`/owner/services/${serviceId}`).set(bearer(token)).expect(204)

    await api().get(`/owner/services/${serviceId}`).set(bearer(token)).expect(404)
    const pro = await api().get(`/owner/professionals/${professionalId}`).set(bearer(token)).expect(200)
    expect(pro.body.professional.services).toEqual([])
  })

  it('exclui um profissional e o serviço deixa de contar com ele', async () => {
    const { token, serviceId, professionalId } = await setup()

    await api().delete(`/owner/professionals/${professionalId}`).set(bearer(token)).expect(204)

    await api().get(`/owner/professionals/${professionalId}`).set(bearer(token)).expect(404)
    const service = await api().get(`/owner/services/${serviceId}`).set(bearer(token)).expect(200)
    expect(service.body.service.professionalCount).toBe(0)
  })

  it('não exclui quem já tem agendamento (pede para desativar)', async () => {
    const { token, serviceId, professionalId } = await setup()
    await createAppointment(token, serviceId, professionalId)

    const s = await api().delete(`/owner/services/${serviceId}`).set(bearer(token)).expect(409)
    expect(s.body.message).toMatch(/Desative/)
    const p = await api().delete(`/owner/professionals/${professionalId}`).set(bearer(token)).expect(409)
    expect(p.body.message).toMatch(/Desative/)

    // Both are still there
    await api().get(`/owner/services/${serviceId}`).set(bearer(token)).expect(200)
    await api().get(`/owner/professionals/${professionalId}`).set(bearer(token)).expect(200)
  })

  it('um dono não exclui serviço nem profissional de outro', async () => {
    const { serviceId, professionalId } = await setup()
    const other = await createOwner('Outra Barbearia')

    await api().delete(`/owner/services/${serviceId}`).set(bearer(other.token)).expect(404)
    await api().delete(`/owner/professionals/${professionalId}`).set(bearer(other.token)).expect(404)
  })
})
