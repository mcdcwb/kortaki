import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { safeLogText } from '../src/middlewares/error-handler.js'
import { prisma } from '../src/lib/prisma.js'
import { api, bearer, book, createBusinessWithTeam, createClient, createOwner } from './helpers.js'

// "Agora": segunda-feira, 07/12/2026, 10:00 em São Paulo.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T13:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

const ADDRESS = {
  zipCode: '88015-200',
  street: 'Rua Luiz Delfino',
  number: '123',
  complement: 'Apto 45',
  neighborhood: 'Centro',
  city: 'Florianópolis',
  state: 'sc',
}

const saveAddress = (token: string, body: object) => api().put('/auth/me/address').set(bearer(token)).send(body)

describe('endereço do cliente', () => {
  it('salva o endereço completo e devolve só para o próprio cliente', async () => {
    const { token } = await createClient()

    const res = await saveAddress(token, ADDRESS).expect(200)
    expect(res.body.user.address).toEqual({
      zipCode: '88015200', // só números
      street: 'Rua Luiz Delfino',
      number: '123',
      complement: 'Apto 45',
      neighborhood: 'Centro',
      city: 'Florianópolis',
      state: 'SC',
    })

    const me = await api().get('/auth/me').set(bearer(token)).expect(200)
    expect(me.body.user.address).toEqual(res.body.user.address)
  })

  it('o complemento é opcional; editar troca o endereço inteiro', async () => {
    const { token } = await createClient()
    await saveAddress(token, ADDRESS).expect(200)

    const res = await saveAddress(token, { ...ADDRESS, number: '500', complement: '' }).expect(200)
    expect(res.body.user.address).toMatchObject({ number: '500', complement: null })
  })

  it('recusa endereço pela metade, com o erro de cada campo que falta', async () => {
    const { token } = await createClient()

    const res = await saveAddress(token, { zipCode: '88015-200', street: 'Rua Luiz Delfino' }).expect(400)
    expect(res.body.fieldErrors).toEqual({
      number: 'Informe o número',
      neighborhood: 'Informe o bairro',
      city: 'Informe a cidade',
      state: 'Informe o estado',
    })

    // Só o complemento também conta como "começou a preencher"
    const onlyComplement = await saveAddress(token, { complement: 'Fundos' }).expect(400)
    expect(Object.keys(onlyComplement.body.fieldErrors).sort()).toEqual(
      ['city', 'neighborhood', 'number', 'state', 'street', 'zipCode'],
    )

    const me = await api().get('/auth/me').set(bearer(token)).expect(200)
    expect(me.body.user.address).toBeNull()
  })

  it('recusa CEP e estado inválidos', async () => {
    const { token } = await createClient()

    const res = await saveAddress(token, { ...ADDRESS, zipCode: '8801-520', state: 'XX' }).expect(400)
    expect(res.body.fieldErrors).toEqual({ zipCode: 'CEP inválido', state: 'Estado inválido. Use a sigla, ex.: PR' })
  })

  it('remove o endereço (pelo botão ou mandando tudo vazio)', async () => {
    const { token } = await createClient()
    await saveAddress(token, ADDRESS).expect(200)

    const removed = await api().delete('/auth/me/address').set(bearer(token)).expect(200)
    expect(removed.body.user.address).toBeNull()

    await saveAddress(token, ADDRESS).expect(200)
    const empty = await saveAddress(token, { zipCode: '', street: '  ' }).expect(200)
    expect(empty.body.user.address).toBeNull()

    const user = await prisma.user.findFirstOrThrow({ where: { email: empty.body.user.email } })
    expect([user.addressZipCode, user.addressStreet, user.addressCity, user.addressState]).toEqual([null, null, null, null])
  })

  it('dono não tem endereço por essa rota', async () => {
    const { token } = await createOwner()
    await saveAddress(token, ADDRESS).expect(403)
  })

  it('não aparece nas rotas públicas nem para o dono do estabelecimento', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    await saveAddress(client.token, ADDRESS).expect(200)

    const booked = await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: '2026-12-08', time: '09:00' })
      .expect(201)
    vi.setSystemTime(new Date('2026-12-08T18:00:00-03:00'))
    const appointmentId = booked.body.appointment.id as string
    await api().patch(`/owner/appointments/${appointmentId}`).set(biz.auth).send({ status: 'COMPLETED' }).expect(200)
    await api().post('/reviews').set(bearer(client.token)).send({ appointmentId, rating: 5 }).expect(201)

    const responses = await Promise.all([
      api().get(`/public/establishments/${biz.slug}`).expect(200),
      api().get(`/public/establishments/${biz.slug}/reviews`).expect(200),
      api().get('/owner/appointments').query({ date: '2026-12-08' }).set(biz.auth).expect(200),
      api().get('/owner/reviews').set(biz.auth).expect(200),
    ])
    for (const res of responses) {
      const text = JSON.stringify(res.body)
      // ("address" do estabelecimento é público de propósito; o do cliente não aparece)
      for (const value of ['Luiz Delfino', '88015200', '88015-200', 'Apto 45', 'Florianópolis']) {
        expect(text).not.toContain(value)
      }
    }
  })

  it('o log de erros do banco não repete o endereço', async () => {
    // Erro de validação do Prisma: a mensagem dele repete os dados enviados
    const error = await prisma.user
      .create({ data: { addressStreet: 'Rua Luiz Delfino', addressCity: 'Florianópolis' } as never })
      .catch((e: unknown) => e)

    expect(String((error as Error).message)).toContain('Luiz Delfino') // o erro original tem o dado...
    const logged = safeLogText(error)
    expect(logged).toMatch(/^PrismaClient/)
    expect(logged).not.toContain('Luiz Delfino') // ...o log não
    expect(logged).not.toContain('Florianópolis')
  })
})
