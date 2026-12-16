import { cnpj, cpf } from 'cpf-cnpj-validator'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { maskCpf, redactDocuments } from '../src/lib/documents.js'
import { hashPassword } from '../src/lib/password.js'
import { prisma } from '../src/lib/prisma.js'
import {
  api,
  bearer,
  book,
  createBusinessWithTeam,
  createClient,
  createLegacyClient,
  createOwner,
  newCpf,
} from './helpers.js'

// "Agora": segunda-feira, 07/12/2026, 10:00 em São Paulo.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T13:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

const TOMORROW = '2026-12-08'

let counter = 0
const registerClient = (data: Record<string, unknown> = {}) =>
  api()
    .post('/auth/register/client')
    .send({
      name: 'Maria Souza',
      email: `maria${++counter}@teste.com`,
      phone: '41988887777',
      cpf: newCpf(),
      password: 'senha12345',
      ...data,
    })

const login = (email: string, password: string) => api().post('/auth/login').send({ email, password })

const cpfOf = async (userId: string) => (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).cpf

// ─── 1. Cadastro de cliente ──────────────────────────────

describe('cadastro de cliente com CPF', () => {
  it('aceita CPF válido com ou sem máscara e guarda só os números', async () => {
    const digits = cpf.generate()
    const res = await registerClient({ cpf: cpf.format(digits) }).expect(201)

    expect(await cpfOf(res.body.user.id)).toBe(digits)
    // Para a tela só vai o CPF escondido
    expect(res.body.user.cpfMasked).toBe(`***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`)
    expect(JSON.stringify(res.body)).not.toContain(digits)

    await registerClient({ cpf: cpf.generate() }).expect(201) // sem máscara
  })

  it('recusa CPF inválido ou faltando', async () => {
    for (const invalid of ['111.111.111-11', '123.456.789-00', '1234567890', 'abc']) {
      const res = await registerClient({ cpf: invalid }).expect(400)
      expect(res.body.fieldErrors.cpf).toBe('CPF inválido')
    }
    const missing = await registerClient({ cpf: undefined }).expect(400)
    expect(missing.body.fieldErrors.cpf).toBe('Informe seu CPF')
  })

  it('recusa CPF já cadastrado, com ou sem máscara', async () => {
    const digits = cpf.generate()
    await registerClient({ cpf: digits }).expect(201)

    const res = await registerClient({ cpf: cpf.format(digits) }).expect(409)
    expect(res.body.message).toBe('Este CPF já está cadastrado')
    expect(res.body.fieldErrors.cpf).toBe('Este CPF já está cadastrado')
  })
})

// ─── 2. Perfil do cliente ────────────────────────────────

describe('perfil: nome e CPF bloqueados', () => {
  it('a API recusa trocar nome ou CPF, mas deixa trocar o celular', async () => {
    const { token, user } = await createClient()
    const before = await cpfOf(user.id)

    for (const body of [{ name: 'Outro Nome' }, { cpf: newCpf() }, { name: 'Outro', phone: '41977776666' }]) {
      const res = await api().patch('/auth/me').set(bearer(token)).send(body).expect(403)
      expect(res.body.message).toBe('Para alterar nome ou CPF, fale com o suporte')
    }

    const saved = await prisma.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(saved).toMatchObject({ name: 'Cliente Teste', cpf: before, phone: '41988887777' })

    const ok = await api().patch('/auth/me').set(bearer(token)).send({ phone: '(41) 97777-6666' }).expect(200)
    expect(ok.body.user.phone).toBe('41977776666')
  })
})

describe('perfil: trocar email', () => {
  it('com a senha atual certa troca o email (e o login passa a ser com ele)', async () => {
    const res = await registerClient({ email: 'antigo@teste.com' }).expect(201)
    const token = res.body.token as string

    const changed = await api()
      .patch('/auth/me/email')
      .set(bearer(token))
      .send({ email: ' Novo@Teste.com ', currentPassword: 'senha12345' })
      .expect(200)
    expect(changed.body.user.email).toBe('novo@teste.com')

    await login('novo@teste.com', 'senha12345').expect(200)
    await login('antigo@teste.com', 'senha12345').expect(401)
  })

  it('com a senha atual errada não troca', async () => {
    const res = await registerClient({ email: 'fica@teste.com' }).expect(201)

    const wrong = await api()
      .patch('/auth/me/email')
      .set(bearer(res.body.token))
      .send({ email: 'outro@teste.com', currentPassword: 'errada123' })
      .expect(400)
    expect(wrong.body.fieldErrors.currentPassword).toBe('Senha atual incorreta')
    await login('fica@teste.com', 'senha12345').expect(200)
  })

  it('recusa formato inválido, email já usado e o domínio da demonstração', async () => {
    await registerClient({ email: 'ocupado@teste.com' }).expect(201)
    const { token } = (await registerClient().expect(201)).body
    const change = (email: string) =>
      api().patch('/auth/me/email').set(bearer(token)).send({ email, currentPassword: 'senha12345' })

    expect((await change('nao-e-email').expect(400)).body.fieldErrors.email).toBe('Email inválido')
    expect((await change('OCUPADO@teste.com').expect(409)).body.message).toBe('Este email já está cadastrado')
    expect((await change('eu@kortaki.demo').expect(400)).body.fieldErrors.email).toMatch(/reservado/)
  })
})

describe('perfil: trocar senha', () => {
  it('com a senha atual certa troca a senha', async () => {
    const res = await registerClient({ email: 'senha@teste.com' }).expect(201)

    await api()
      .patch('/auth/me/password')
      .set(bearer(res.body.token))
      .send({ currentPassword: 'senha12345', newPassword: 'novasenha99', newPasswordConfirmation: 'novasenha99' })
      .expect(204)

    await login('senha@teste.com', 'novasenha99').expect(200)
    await login('senha@teste.com', 'senha12345').expect(401)
  })

  it('com a senha atual errada não troca', async () => {
    const res = await registerClient({ email: 'errada@teste.com' }).expect(201)

    const wrong = await api()
      .patch('/auth/me/password')
      .set(bearer(res.body.token))
      .send({ currentPassword: 'errada123', newPassword: 'novasenha99', newPasswordConfirmation: 'novasenha99' })
      .expect(400)
    expect(wrong.body.fieldErrors.currentPassword).toBe('Senha atual incorreta')
    await login('errada@teste.com', 'senha12345').expect(200)
  })

  it('a nova senha segue as regras do cadastro e precisa ser repetida igual', async () => {
    const { token } = (await registerClient().expect(201)).body
    const change = (newPassword: string, newPasswordConfirmation = newPassword) =>
      api()
        .patch('/auth/me/password')
        .set(bearer(token))
        .send({ currentPassword: 'senha12345', newPassword, newPasswordConfirmation })

    expect((await change('curta').expect(400)).body.fieldErrors.newPassword).toMatch(/pelo menos 8/)
    expect((await change('a'.repeat(73)).expect(400)).body.fieldErrors.newPassword).toMatch(/no máximo 72/)
    expect((await change('novasenha99', 'outrasenha99').expect(400)).body.fieldErrors.newPasswordConfirmation).toBe(
      'As senhas não são iguais',
    )
  })

  it('conta demo não troca email nem senha', async () => {
    await prisma.user.create({
      data: {
        name: 'Demo',
        email: 'cliente@kortaki.demo',
        cpf: newCpf(),
        passwordHash: await hashPassword('demo1234'),
        role: 'CLIENT',
      },
    })
    const token = (await login('cliente@kortaki.demo', 'demo1234').expect(200)).body.token as string

    const email = await api()
      .patch('/auth/me/email')
      .set(bearer(token))
      .send({ email: 'meu@teste.com', currentPassword: 'demo1234' })
      .expect(403)
    expect(email.body.message).toMatch(/demonstração/)
    await api()
      .patch('/auth/me/password')
      .set(bearer(token))
      .send({ currentPassword: 'demo1234', newPassword: 'novasenha99', newPasswordConfirmation: 'novasenha99' })
      .expect(403)

    await login('cliente@kortaki.demo', 'demo1234').expect(200)
  })
})

// ─── 3. Clientes antigos, sem CPF ────────────────────────

describe('cliente antigo sem CPF', () => {
  it('não agenda sem CPF; informa o CPF uma vez e depois agenda', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createLegacyClient()
    const me = await api().get('/auth/me').set(bearer(client.token)).expect(200)
    expect(me.body.user.cpfMasked).toBeNull()

    const refused = await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '09:00' })
      .expect(403)
    expect(refused.body.message).toBe('Informe seu CPF para agendar. Ele é pedido uma vez só.')
    expect(refused.body.fieldErrors.cpf).toBeDefined()

    const digits = cpf.generate()
    const saved = await api().post('/auth/me/cpf').set(bearer(client.token)).send({ cpf: cpf.format(digits) }).expect(200)
    expect(saved.body.user.cpfMasked).toBe(maskCpf(digits))
    expect(await cpfOf(client.user.id)).toBe(digits)

    await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '09:00' }).expect(201)
  })

  it('o CPF só pode ser informado uma vez', async () => {
    const client = await createLegacyClient()
    await api().post('/auth/me/cpf').set(bearer(client.token)).send({ cpf: newCpf() }).expect(200)

    const again = await api().post('/auth/me/cpf').set(bearer(client.token)).send({ cpf: newCpf() }).expect(409)
    expect(again.body.message).toMatch(/fale com o suporte/)

    // Quem já tinha CPF desde o cadastro também não troca por aqui
    const withCpf = await createClient()
    await api().post('/auth/me/cpf').set(bearer(withCpf.token)).send({ cpf: newCpf() }).expect(409)
  })

  it('recusa CPF inválido ou de outra conta', async () => {
    const other = (await registerClient().expect(201)).body.user
    const otherCpf = (await cpfOf(other.id))!
    const client = await createLegacyClient()

    const invalid = await api().post('/auth/me/cpf').set(bearer(client.token)).send({ cpf: '111.111.111-11' }).expect(400)
    expect(invalid.body.fieldErrors.cpf).toBe('CPF inválido')

    const taken = await api().post('/auth/me/cpf').set(bearer(client.token)).send({ cpf: otherCpf }).expect(409)
    expect(taken.body.message).toBe('Este CPF já está cadastrado')
    expect(await cpfOf(client.user.id)).toBeNull()
  })

  it('dono não informa CPF por essa rota', async () => {
    const { token } = await createOwner()
    await api().post('/auth/me/cpf').set(bearer(token)).send({ cpf: newCpf() }).expect(403)
  })
})

// ─── 4. Estabelecimentos: CPF ou CNPJ opcional ───────────

describe('CPF ou CNPJ do estabelecimento', () => {
  const registerBusiness = (taxId?: string | null) =>
    api()
      .post('/auth/register/business')
      .send({
        name: 'Dono',
        email: `dono${++counter}@teste.com`,
        phone: '41999990000',
        password: 'senha12345',
        businessName: 'Salão Teste',
        businessType: 'BEAUTY_SALON',
        ...(taxId !== undefined && { taxId }),
      })
  const taxIdOf = async (token: string) =>
    (await api().get('/owner/establishment').set(bearer(token)).expect(200)).body.establishment.taxId

  it('é opcional no cadastro', async () => {
    const withoutIt = await registerBusiness().expect(201)
    expect(await taxIdOf(withoutIt.body.token)).toBeNull()
    const empty = await registerBusiness('').expect(201)
    expect(await taxIdOf(empty.body.token)).toBeNull()
  })

  it('aceita CPF ou CNPJ (com ou sem máscara) e guarda sem a máscara', async () => {
    const cpfDigits = cpf.generate()
    const withCpf = await registerBusiness(cpf.format(cpfDigits)).expect(201)
    expect(await taxIdOf(withCpf.body.token)).toBe(cpfDigits)

    const cnpjRaw = cnpj.generate() // pode ter letras (formato novo)
    const withCnpj = await registerBusiness(cnpj.format(cnpjRaw)).expect(201)
    expect(await taxIdOf(withCnpj.body.token)).toBe(cnpjRaw)
  })

  it('recusa CPF ou CNPJ inválido', async () => {
    for (const invalid of ['111.111.111-11', '11.111.111/1111-11', '12345', '123.456.789-0']) {
      const res = await registerBusiness(invalid).expect(400)
      expect(res.body.fieldErrors.taxId).toBe('CPF ou CNPJ inválido')
    }
  })

  it('o dono edita e apaga nos dados do negócio', async () => {
    const { token } = await createOwner()
    const auth = bearer(token)
    const cnpjRaw = cnpj.generate()

    const set = await api().patch('/owner/establishment').set(auth).send({ taxId: cnpj.format(cnpjRaw) }).expect(200)
    expect(set.body.establishment.taxId).toBe(cnpjRaw)

    // Mudar outra coisa não apaga
    await api().patch('/owner/establishment').set(auth).send({ description: 'Oi' }).expect(200)
    expect(await taxIdOf(token)).toBe(cnpjRaw)

    const invalid = await api().patch('/owner/establishment').set(auth).send({ taxId: '000' }).expect(400)
    expect(invalid.body.fieldErrors.taxId).toBe('CPF ou CNPJ inválido')

    await api().patch('/owner/establishment').set(auth).send({ taxId: '' }).expect(200)
    expect(await taxIdOf(token)).toBeNull()
  })
})

// ─── 5. Privacidade ──────────────────────────────────────

describe('CPF e CNPJ fora das rotas públicas e dos dados de outros usuários', () => {
  it('não aparecem na página pública, nas avaliações nem na agenda do dono', async () => {
    const biz = await createBusinessWithTeam()
    const cnpjRaw = cnpj.generate()
    await api().patch('/owner/establishment').set(biz.auth).send({ taxId: cnpjRaw }).expect(200)

    const cpfDigits = cpf.generate()
    const client = (await registerClient({ cpf: cpfDigits }).expect(201)).body
    const booked = await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: TOMORROW, time: '09:00' })
      .expect(201)
    vi.setSystemTime(new Date('2026-12-08T18:00:00-03:00'))
    const appointmentId = booked.body.appointment.id as string
    await api().patch(`/owner/appointments/${appointmentId}`).set(biz.auth).send({ status: 'COMPLETED' }).expect(200)
    await api().post('/reviews').set(bearer(client.token)).send({ appointmentId, rating: 5 }).expect(201)

    const responses = await Promise.all([
      api().get(`/public/establishments/${biz.slug}`).expect(200),
      api().get(`/public/establishments/${biz.slug}/reviews`).expect(200),
      api().get(`/public/establishments/${biz.slug}/manifest`),
      api().get(`/public/establishments/${biz.slug}/availability`).query({ serviceIds: biz.corte, date: '2026-12-09' }),
      api().get('/owner/appointments').query({ date: TOMORROW }).set(biz.auth).expect(200),
      api().get('/owner/reviews').set(biz.auth).expect(200),
      api().get('/auth/me').set(bearer(client.token)).expect(200),
      api().get('/appointments').set(bearer(client.token)).expect(200),
    ])

    for (const res of responses) {
      const text = JSON.stringify(res.body) + res.text
      expect(text).not.toContain(cpfDigits)
      expect(text).not.toContain(cpf.format(cpfDigits))
      expect(text).not.toContain(cnpjRaw)
      expect(text).not.toContain(cnpj.format(cnpjRaw))
    }
    // A página pública nem tem o campo
    expect(responses[0].body.establishment).not.toHaveProperty('taxId')
  })

  it('o log de erros esconde CPF e CNPJ', () => {
    const cpfDigits = cpf.generate()
    const cnpjDigits = '11222333000181'
    const text = redactDocuments(`falhou: cpf ${cpfDigits}, ${cpf.format(cpfDigits)}, cnpj 11.222.333/0001-81 e ${cnpjDigits}`)
    expect(text).not.toMatch(/\d{11}/)
    expect(text).not.toContain(cpf.format(cpfDigits))
    expect(text).not.toContain('11.222.333/0001-81')
    expect(text).toContain('[documento]')
  })
})
