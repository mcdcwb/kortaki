import request from 'supertest'
import { app } from '../src/app.js'

export const api = () => request(app)

let counter = 0
const uniqueEmail = (prefix: string) => `${prefix}${++counter}-${Date.now()}@teste.com`

/** Creates a business owner and returns their token. */
export async function createOwner(businessName = 'Barbearia Teste') {
  const res = await api()
    .post('/auth/register/business')
    .send({
      name: 'Dono Teste',
      email: uniqueEmail('dono'),
      phone: '41999990000',
      password: 'senha12345',
      businessName,
    })
    .expect(201)
  return { token: res.body.token as string, user: res.body.user }
}

/** Creates a client and returns their token. */
export async function createClient() {
  const res = await api()
    .post('/auth/register/client')
    .send({
      name: 'Cliente Teste',
      email: uniqueEmail('cliente'),
      phone: '41988887777',
      password: 'senha12345',
    })
    .expect(201)
  return { token: res.body.token as string, user: res.body.user }
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })

/** Smallest valid PNG (1x1 pixel). */
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)
