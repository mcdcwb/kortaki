import { describe, expect, it } from 'vitest'
import { api, bearer, createClient, createOwner, newCpf } from './helpers.js'

const client = {
  name: 'Ana Teste',
  email: 'ana@teste.com',
  phone: '(41) 98888-7777',
  cpf: newCpf(),
  password: 'senha12345',
}

describe('cadastro de cliente', () => {
  it('cria o cliente e devolve o token', async () => {
    const res = await api().post('/auth/register/client').send(client).expect(201)

    expect(res.body.token).toEqual(expect.any(String))
    expect(res.body.user).toMatchObject({ name: 'Ana Teste', phone: '41988887777', role: 'CLIENT' })
    expect(res.body.user.passwordHash).toBeUndefined()
  })

  it('recusa email repetido, mesmo com maiúsculas', async () => {
    await api().post('/auth/register/client').send(client).expect(201)
    const res = await api()
      .post('/auth/register/client')
      .send({ ...client, email: 'ANA@Teste.com', cpf: newCpf() })
      .expect(409)

    expect(res.body.message).toBe('Este email já está cadastrado')
  })

  it('mostra o erro de cada campo inválido', async () => {
    const res = await api()
      .post('/auth/register/client')
      .send({ name: '', email: 'nao-e-email', phone: '123', password: '123' })
      .expect(400)

    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['cpf', 'email', 'name', 'password', 'phone'])
  })
})

describe('cadastro de negócio', () => {
  const owner = { ...client, email: 'ze@teste.com', businessName: 'Barbearia do Zé!', businessType: 'BARBERSHOP' }

  it('gera o slug a partir do nome', async () => {
    const { token } = await createOwnerWith(owner)
    const res = await api().get('/owner/establishment').set(bearer(token)).expect(200)

    expect(res.body.establishment.slug).toBe('barbearia-do-ze')
  })

  it('usa o próximo número quando o slug já existe ou é reservado', async () => {
    await createOwnerWith(owner)
    const second = await createOwnerWith({ ...owner, email: 'outro@teste.com' })
    const reserved = await createOwnerWith({ ...owner, email: 'res@teste.com', businessName: 'Painel' })

    const slugOf = async (token: string) =>
      (await api().get('/owner/establishment').set(bearer(token))).body.establishment.slug

    expect(await slugOf(second.token)).toBe('barbearia-do-ze-2')
    expect(await slugOf(reserved.token)).toBe('painel-2')
  })

  it('"buscar" é reservado (é a tela de busca do app)', async () => {
    const { token } = await createOwnerWith({ ...owner, email: 'buscar@teste.com', businessName: 'Buscar' })
    const res = await api().get('/owner/establishment').set(bearer(token)).expect(200)
    expect(res.body.establishment.slug).toBe('buscar-2')
  })

  async function createOwnerWith(data: typeof owner) {
    const res = await api().post('/auth/register/business').send(data).expect(201)
    return { token: res.body.token as string }
  }
})

describe('login e /auth/me', () => {
  it('entra com email e senha', async () => {
    await api().post('/auth/register/client').send(client).expect(201)
    const res = await api()
      .post('/auth/login')
      .send({ email: 'ANA@teste.com', password: 'senha12345' })
      .expect(200)

    expect(res.body.user.role).toBe('CLIENT')

    const me = await api().get('/auth/me').set(bearer(res.body.token)).expect(200)
    expect(me.body.user.email).toBe('ana@teste.com')
  })

  it('usa a mesma mensagem para senha errada e email inexistente', async () => {
    await api().post('/auth/register/client').send(client).expect(201)

    const wrongPassword = await api()
      .post('/auth/login')
      .send({ email: client.email, password: 'errada123' })
      .expect(401)
    const unknownEmail = await api()
      .post('/auth/login')
      .send({ email: 'ninguem@teste.com', password: 'errada123' })
      .expect(401)

    expect(wrongPassword.body.message).toBe('Email ou senha incorretos')
    expect(unknownEmail.body.message).toBe(wrongPassword.body.message)
  })

  it('recusa sem token ou com token inválido', async () => {
    await api().get('/auth/me').expect(401)
    await api().get('/auth/me').set(bearer('abc.def.ghi')).expect(401)
  })
})

describe('proteção do painel', () => {
  it('cliente não acessa rotas do dono', async () => {
    const { token } = await createClient()
    await api().get('/owner/establishment').set(bearer(token)).expect(403)
    await api().get('/owner/services').set(bearer(token)).expect(403)
  })

  it('dono acessa', async () => {
    const { token } = await createOwner()
    await api().get('/owner/establishment').set(bearer(token)).expect(200)
  })
})
