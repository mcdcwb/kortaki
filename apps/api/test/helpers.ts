import { cpf } from 'cpf-cnpj-validator'
import request from 'supertest'
import { app } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

export const api = () => request(app)

let counter = 0
const uniqueEmail = (prefix: string) => `${prefix}${++counter}-${Date.now()}@teste.com`

/** Creates a business owner and returns their token. */
export async function createOwner(businessName = 'Barbearia Teste', businessType = 'BARBERSHOP') {
  const res = await api()
    .post('/auth/register/business')
    .send({
      name: 'Dono Teste',
      email: uniqueEmail('dono'),
      phone: '41999990000',
      password: 'senha12345',
      businessName,
      businessType,
    })
    .expect(201)
  return { token: res.body.token as string, user: res.body.user }
}

/** A valid CPF (made by the package) for a new account. */
export const newCpf = () => cpf.generate()

/** Creates a client (with a valid CPF) and returns their token. */
export async function createClient() {
  const res = await api()
    .post('/auth/register/client')
    .send({
      name: 'Cliente Teste',
      email: uniqueEmail('cliente'),
      phone: '41988887777',
      cpf: newCpf(),
      password: 'senha12345',
    })
    .expect(201)
  return { token: res.body.token as string, user: res.body.user }
}

/** A client created before the CPF existed (no CPF in the database). */
export async function createLegacyClient() {
  const client = await createClient()
  await prisma.user.update({ where: { id: client.user.id }, data: { cpf: null } })
  return client
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })

/** Smallest valid PNG (1x1 pixel). */
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

type Hours = { opensAt: string; closesAt: string; breakStartsAt?: string; breakEndsAt?: string }

/** Monday to Saturday open (default 09:00–18:00 with lunch 12:00–13:00). Sunday closed. */
export function weekHours(hours: Hours = { opensAt: '09:00', closesAt: '18:00', breakStartsAt: '12:00', breakEndsAt: '13:00' }) {
  return [0, 1, 2, 3, 4, 5, 6].map((weekday) => (weekday === 0 ? { weekday, open: false } : { weekday, open: true, ...hours }))
}

/** Business with business hours and "Corte" (30 min, R$ 45) done by Zé and Ana. */
export async function createBusinessWithTeam(businessName = 'Barbearia do Zé', hours?: Hours) {
  const { token } = await createOwner(businessName)
  const auth = bearer(token)

  await api().put('/owner/business-hours').set(auth).send({ days: weekHours(hours) }).expect(200)
  const corte = (
    await api().post('/owner/services').set(auth).send({ name: 'Corte', priceCents: 4500, durationMinutes: 30 }).expect(201)
  ).body.service.id as string

  const addPro = async (name: string) =>
    (await api().post('/owner/professionals').set(auth).send({ name, serviceIds: [corte] }).expect(201)).body
      .professional.id as string
  const ze = await addPro('Zé')
  const ana = await addPro('Ana')

  const slug = (await api().get('/owner/establishment').set(auth)).body.establishment.slug as string
  return { token, auth, slug, corte, ze, ana }
}

/** Books as the client. professionalId null = "qualquer um". */
export function book(
  clientToken: string,
  data: { serviceId: string; professionalId: string | null; date: string; time: string },
) {
  return api().post('/appointments').set(bearer(clientToken)).send(data)
}
