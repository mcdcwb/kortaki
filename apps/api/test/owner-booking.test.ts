import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { sendDueReminders } from '../src/lib/reminders.js'
import { api, bearer, book, createBusinessWithTeam, createClient, newCpf } from './helpers.js'

// "Agora": segunda-feira, 07/12/2026, 10:00 em São Paulo.
// O estabelecimento de teste abre de 09:00 às 18:00, com almoço de 12:00 às 13:00.
const NOW = new Date('2026-12-07T13:00:00Z')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

type Business = Awaited<ReturnType<typeof createBusinessWithTeam>>

const newBooking = (biz: Business, body: Record<string, unknown>) =>
  api()
    .post('/owner/appointments')
    .set(biz.auth)
    .send({ serviceIds: [biz.corte], professionalId: biz.ze, date: '2026-12-08', time: '10:00', ...body })

const walkIn = (name = 'João da Silva', phone = '(41) 99876-5432') => ({ type: 'no-login', name, phone })

const suggestions = async (biz: Business, busca: string) =>
  (await api().get('/owner/clients').query({ busca }).set(biz.auth).expect(200)).body.clients as {
    id: string
    name: string
    phone: string | null
    hasAccount: boolean
  }[]

describe('dono agenda para um cliente sem conta', () => {
  it('cria o cliente sem login (só nome e celular), sem CPF, com a etiqueta na agenda', async () => {
    const biz = await createBusinessWithTeam()
    const res = await newBooking(biz, { client: walkIn() }).expect(201)

    expect(res.body.appointment).toMatchObject({
      bookedByOwner: true,
      status: 'CONFIRMED',
      client: { name: 'João da Silva', phone: '41998765432', hasAccount: false },
      professional: { name: 'Zé' },
    })
    expect(res.body.establishment.name).toBe('Barbearia do Zé')

    const user = await prisma.user.findFirstOrThrow({ where: { name: 'João da Silva' } })
    expect(user).toMatchObject({ email: null, passwordHash: null, cpf: null, role: 'CLIENT', phone: '41998765432' })
    expect(user.createdByEstablishmentId).not.toBeNull()

    const agenda = await api().get('/owner/appointments').query({ date: '2026-12-08' }).set(biz.auth).expect(200)
    expect(agenda.body.appointments).toEqual([
      expect.objectContaining({ bookedByOwner: true, client: { name: 'João da Silva', phone: '41998765432' } }),
    ])
  })

  it('reaproveita pelo celular só no mesmo estabelecimento, e nunca liga a uma conta de verdade', async () => {
    const biz = await createBusinessWithTeam()
    const other = await createBusinessWithTeam('Salão da Ana')
    // Uma conta de verdade com o mesmo celular (createClient usa 41988887777)
    const account = await createClient()
    await book(account.token, { serviceId: biz.corte, professionalId: biz.ana, date: '2026-12-09', time: '10:00' }).expect(201)

    await newBooking(biz, { client: walkIn('Maria', '41988887777') }).expect(201)
    await newBooking(biz, { client: walkIn('Maria Souza', '41988887777'), time: '11:00' }).expect(201)
    await newBooking(other, { client: walkIn('Maria', '41988887777'), professionalId: other.ze, serviceIds: [other.corte] })
      .expect(201)

    const noLogin = await prisma.user.findMany({ where: { phone: '41988887777', createdByEstablishmentId: { not: null } } })
    expect(noLogin).toHaveLength(2) // um em cada estabelecimento
    const mine = noLogin.find((u) => u.name === 'Maria Souza')! // o nome foi atualizado
    expect(await prisma.appointment.count({ where: { clientId: mine.id } })).toBe(2)

    // A conta de verdade não ganhou nenhum agendamento
    const accountList = await api().get('/appointments').set(bearer(account.token)).expect(200)
    expect(accountList.body.upcoming).toHaveLength(1)
  })

  it('valida nome, celular e serviços', async () => {
    const biz = await createBusinessWithTeam()
    const res = await newBooking(biz, { client: { type: 'no-login', name: 'J', phone: '4133334444' }, serviceIds: [] }).expect(400)
    expect(res.body.fieldErrors).toMatchObject({
      'client.name': expect.any(String),
      'client.phone': 'Celular inválido. Informe DDD + 9 números',
      serviceIds: 'Escolha o serviço',
    })
    await newBooking(biz, { client: walkIn(), date: '2026-12-06' }).expect(400) // ontem
    await newBooking(biz, { client: walkIn(), date: '2027-01-10' }).expect(400) // passa de 30 dias
  })
})

describe('dono agenda para um cliente com conta', () => {
  it('vai para a conta dele, com o plano aplicado, sem pedir CPF', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    // Já agendou aqui antes (por isso aparece nas sugestões)
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: '2026-12-07', time: '15:00' }).expect(201)
    // E tem plano ativo com o corte
    const establishment = await prisma.establishment.findUniqueOrThrow({ where: { slug: biz.slug } })
    const plan = await prisma.plan.create({
      data: {
        establishmentId: establishment.id,
        name: 'Plano Corte',
        priceCents: 7990,
        items: { create: [{ serviceId: biz.corte, quantityPerMonth: 4 }] },
      },
    })
    await prisma.subscription.create({
      data: {
        planId: plan.id,
        clientId: client.user.id,
        establishmentId: establishment.id,
        status: 'ACTIVE',
        stripeSubscriptionId: 'sub_owner_booking',
        priceCents: 9990,
        currentPeriodStart: new Date('2026-12-01T03:00:00Z'),
        currentPeriodEnd: new Date('2027-01-01T03:00:00Z'),
      },
    })
    // A exigência de CPF não vale para o dono
    await prisma.user.update({ where: { id: client.user.id }, data: { cpf: null } })

    const [suggestion] = await suggestions(biz, 'Cliente Te')
    expect(suggestion).toMatchObject({ id: client.user.id, hasAccount: true })

    // Na confirmação, o dono já vê o que o plano cobre
    const coverage = await api()
      .get(`/owner/clients/${suggestion.id}/coverage`)
      .query({ serviceIds: biz.corte, date: '2026-12-08', time: '10:00' })
      .set(biz.auth)
      .expect(200)
    expect(coverage.body.services).toEqual([{ serviceId: biz.corte, planName: 'Plano Corte', limitReached: null }])

    const res = await newBooking(biz, { client: { type: 'account', id: suggestion.id } }).expect(201)
    expect(res.body.appointment.services[0]).toMatchObject({ planName: 'Plano Corte' })
    expect(res.body.appointment.client.hasAccount).toBe(true)

    const mine = await api().get('/appointments').set(bearer(client.token)).expect(200)
    expect(mine.body.upcoming.map((a: { id: string }) => a.id)).toContain(res.body.appointment.id)
  })

  it('não aceita uma conta que nunca agendou aqui', async () => {
    const biz = await createBusinessWithTeam()
    const stranger = await createClient()
    const res = await newBooking(biz, { client: { type: 'account', id: stranger.user.id } }).expect(404)
    expect(res.body.message).toBe('Cliente não encontrado')
    // Nem o dono (conta de dono não é cliente)
    await newBooking(biz, { client: { type: 'account', id: (await prisma.establishment.findUniqueOrThrow({ where: { slug: biz.slug } })).ownerId } })
      .expect(404)
  })
})

describe('horário', () => {
  it('"Outro horário": encaixe fora do expediente e no almoço', async () => {
    const biz = await createBusinessWithTeam()
    // 20:00 (fecha às 18:00): só como encaixe
    await newBooking(biz, { client: walkIn(), time: '20:00' }).expect(409)
    await newBooking(biz, { client: walkIn(), time: '20:00', custom: true }).expect(201)
    await newBooking(biz, { client: walkIn(), time: '12:15', custom: true }).expect(201)
    // Quem chegou agora: hoje, num horário que já começou
    await newBooking(biz, { client: walkIn(), date: '2026-12-07', time: '09:45', custom: true }).expect(201)
    // Horário livre que já passou (sem ser encaixe): recusa
    await newBooking(biz, { client: walkIn(), date: '2026-12-07', time: '09:00' }).expect(400)
  })

  it('recusa horário por cima de outro agendamento do mesmo profissional', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: '2026-12-08', time: '10:00' }).expect(201)

    const clash = await newBooking(biz, { client: walkIn(), time: '10:15', custom: true }).expect(409)
    expect(clash.body.message).toBe('Esse horário fica por cima de outro agendamento de Zé.')
    const taken = await newBooking(biz, { client: walkIn(), time: '10:00' }).expect(409)
    expect(taken.body.message).toMatch(/não está mais disponível/)
    // Outro profissional, mesmo horário: pode
    await newBooking(biz, { client: walkIn(), time: '10:15', custom: true, professionalId: biz.ana }).expect(201)
    // Logo depois do fim: pode
    await newBooking(biz, { client: walkIn(), time: '10:30', custom: true }).expect(201)
  })

  it('vários serviços: só profissional que faz todos, com a duração total', async () => {
    const biz = await createBusinessWithTeam()
    const barba = (
      await api()
        .post('/owner/services')
        .set(biz.auth)
        .send({ name: 'Barba', priceCents: 3000, durationMinutes: 30, cleanupMinutes: 5, professionalIds: [biz.ze] })
        .expect(201)
    ).body.service.id as string

    await newBooking(biz, { client: walkIn(), serviceIds: [biz.corte, barba], professionalId: biz.ana }).expect(400)
    const res = await newBooking(biz, { client: walkIn(), serviceIds: [barba, biz.corte] }).expect(201)
    // Barba (30, limpeza 5) + Corte (30) = 55 min, na ordem da lista (Barba, Corte)
    const { startsAt, endsAt, services } = res.body.appointment
    expect((Date.parse(endsAt) - Date.parse(startsAt)) / 60_000).toBe(55)
    expect(services.map((s: { name: string }) => s.name)).toEqual(['Barba', 'Corte'])
  })
})

describe('"Qualquer um"', () => {
  const freeTimes = async (biz: Business, query: Record<string, string> = {}) =>
    (
      await api()
        .get('/owner/availability')
        .query({ serviceIds: biz.corte, date: '2026-12-08', ...query })
        .set(biz.auth)
        .expect(200)
    ).body.times as { time: string; professionalIds: string[] }[]
  const at = (times: { time: string; professionalIds: string[] }[], time: string) =>
    times.find((t) => t.time === time)?.professionalIds
  const fitIn = async (biz: Business, time: string) =>
    (
      await api()
        .get('/owner/availability/fit-in')
        .query({ serviceIds: biz.corte, date: '2026-12-08', time })
        .set(biz.auth)
        .expect(200)
    ).body.professionalIds as string[]
  const anyone = { professionalId: undefined, anyProfessional: true }

  it('junta os horários de todos os profissionais que fazem os serviços', async () => {
    const biz = await createBusinessWithTeam()
    // Bia não faz corte: nunca entra no "Qualquer um"
    const bia = (await api().post('/owner/professionals').set(biz.auth).send({ name: 'Bia', serviceIds: [] }).expect(201))
      .body.professional.id as string
    const client = await createClient()
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: '2026-12-08', time: '10:00' }).expect(201)
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ana, date: '2026-12-08', time: '11:00' }).expect(201)

    const times = await freeTimes(biz)
    expect(at(times, '10:00')).toEqual([biz.ana]) // Zé ocupado, Ana livre
    expect(at(times, '11:00')).toEqual([biz.ze]) // Ana ocupada, Zé livre
    expect(at(times, '09:00')).toHaveLength(2)
    expect(times.some((t) => t.professionalIds.includes(bia))).toBe(false)

    // Com o filtro de profissional: só os horários dele
    const onlyZe = await freeTimes(biz, { professionalId: biz.ze })
    expect(at(onlyZe, '10:00')).toBeUndefined()
    expect(at(onlyZe, '11:00')).toEqual([biz.ze])
  })

  it('escolhe sozinho quem tem menos agendamentos no dia (a regra do cliente)', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ana, date: '2026-12-08', time: '14:00' }).expect(201)
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ana, date: '2026-12-08', time: '15:00' }).expect(201)

    // A sugestão vem primeiro: Zé (0 no dia) antes de Ana (2)
    expect(at(await freeTimes(biz), '09:00')).toEqual([biz.ze, biz.ana])

    // Sem profissional escolhido, a API usa a mesma regra
    const res = await newBooking(biz, { client: walkIn(), time: '09:00', ...anyone }).expect(201)
    expect(res.body.appointment.professional).toMatchObject({ id: biz.ze, name: 'Zé' })
    expect(res.body.professionalChanged).toBe(false)
  })

  it('o dono pode trocar por outro profissional livre no mesmo horário', async () => {
    const biz = await createBusinessWithTeam()
    const times = await freeTimes(biz)
    const [suggested, other] = at(times, '09:00')!
    const res = await newBooking(biz, { client: walkIn(), time: '09:00', anyProfessional: true, professionalId: other }).expect(201)
    expect(res.body.appointment.professional.id).toBe(other)
    expect(res.body.appointment.professional.id).not.toBe(suggested)
    expect(res.body.professionalChanged).toBe(false)
  })

  it('encaixe: escolhe quem não tem nada no horário, ou avisa que ninguém está livre', async () => {
    const biz = await createBusinessWithTeam()
    // 20:00 (fora do expediente): Zé já tem um encaixe
    await newBooking(biz, { client: walkIn('Primeiro', '41990000001'), time: '20:00', custom: true }).expect(201)

    expect(await fitIn(biz, '20:00')).toEqual([biz.ana])
    expect(await fitIn(biz, '20:30')).toHaveLength(2) // Zé termina às 20:30
    const res = await newBooking(biz, { client: walkIn(), time: '20:00', custom: true, ...anyone }).expect(201)
    expect(res.body.appointment.professional.id).toBe(biz.ana)

    // Agora os dois estão ocupados às 20:15
    expect(await fitIn(biz, '20:15')).toEqual([])
    const none = await newBooking(biz, { client: walkIn(), time: '20:15', custom: true, ...anyone }).expect(409)
    expect(none.body.message).toBe('Nenhum profissional livre nesse horário. Escolha outro horário.')
  })

  it('profissional ocupado no meio tempo: a API fica com outro livre, ou recusa se ninguém sobrar', async () => {
    const biz = await createBusinessWithTeam()
    const client = await createClient()
    // A tela mostrou 10:00 com Zé escolhido...
    expect(at(await freeTimes(biz), '10:00')).toContain(biz.ze)
    // ...mas um cliente marcou Zé às 10:00 antes de o dono confirmar
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: '2026-12-08', time: '10:00' }).expect(201)

    const res = await newBooking(biz, { client: walkIn(), time: '10:00', anyProfessional: true, professionalId: biz.ze })
      .expect(201)
    expect(res.body.appointment.professional).toMatchObject({ id: biz.ana, name: 'Ana' })
    expect(res.body.professionalChanged).toBe(true)

    // Ninguém mais livre às 10:00
    const none = await newBooking(biz, {
      client: walkIn('Outro', '41990000002'),
      time: '10:00',
      anyProfessional: true,
      professionalId: biz.ze,
    }).expect(409)
    expect(none.body.message).toBe('Nenhum profissional livre nesse horário. Escolha outro horário.')

    // Profissional escolhido pelo filtro (sem "Qualquer um"): não troca sozinho
    await book(client.token, { serviceId: biz.corte, professionalId: biz.ze, date: '2026-12-08', time: '11:00' }).expect(201)
    const taken = await newBooking(biz, { client: walkIn('Mais Um', '41990000003'), time: '11:00' }).expect(409)
    expect(taken.body.message).toMatch(/não está mais disponível/)
  })

  it('sem "Qualquer um", o profissional continua obrigatório', async () => {
    const biz = await createBusinessWithTeam()
    const res = await newBooking(biz, { client: walkIn(), professionalId: undefined }).expect(400)
    expect(res.body.fieldErrors).toMatchObject({ professionalId: 'Escolha o profissional' })
  })

  it('as rotas de horários são só do dono e só do próprio estabelecimento', async () => {
    const biz = await createBusinessWithTeam()
    const other = await createBusinessWithTeam('Salão da Ana')
    const client = await createClient()
    await api().get('/owner/availability').query({ serviceIds: biz.corte, date: '2026-12-08' }).expect(401)
    await api()
      .get('/owner/availability')
      .query({ serviceIds: biz.corte, date: '2026-12-08' })
      .set(bearer(client.token))
      .expect(403)
    await api()
      .get('/owner/availability/fit-in')
      .query({ serviceIds: other.corte, date: '2026-12-08', time: '10:00' })
      .set(biz.auth)
      .expect(404)
  })
})

describe('segurança e privacidade', () => {
  it('dono não usa serviços, profissionais nem clientes de outro estabelecimento', async () => {
    const biz = await createBusinessWithTeam()
    const other = await createBusinessWithTeam('Salão da Ana')
    await newBooking(biz, { client: walkIn(), serviceIds: [other.corte] }).expect(404)
    await newBooking(biz, { client: walkIn(), professionalId: other.ze }).expect(404)

    // Cliente sem login do outro estabelecimento
    await newBooking(other, { client: walkIn('Pedro', '41991112222'), professionalId: other.ze, serviceIds: [other.corte] })
      .expect(201)
    const pedro = await prisma.user.findFirstOrThrow({ where: { name: 'Pedro' } })
    await newBooking(biz, { client: { type: 'account', id: pedro.id } }).expect(404)
    await api()
      .get(`/owner/clients/${pedro.id}/coverage`)
      .query({ serviceIds: biz.corte, date: '2026-12-08', time: '10:00' })
      .set(biz.auth)
      .expect(404)

    // Cliente e visitante não usam a rota
    const client = await createClient()
    await api().post('/owner/appointments').set(bearer(client.token)).send({}).expect(403)
    await api().get('/owner/clients').query({ busca: 'Pe' }).expect(401)
  })

  it('sugestões só com clientes do próprio estabelecimento (por nome ou celular)', async () => {
    const biz = await createBusinessWithTeam()
    const other = await createBusinessWithTeam('Salão da Ana')
    await newBooking(biz, { client: walkIn('Carlos Lima', '41991110000') }).expect(201)
    await newBooking(other, { client: walkIn('Carla Rocha', '41991113333'), professionalId: other.ze, serviceIds: [other.corte] })
      .expect(201)
    // Conta que agendou só no outro
    const elsewhere = await createClient()
    await book(elsewhere.token, { serviceId: other.corte, professionalId: other.ze, date: '2026-12-09', time: '10:00' }).expect(201)

    expect((await suggestions(biz, 'car')).map((c) => c.name)).toEqual(['Carlos Lima'])
    expect((await suggestions(biz, '9111')).map((c) => c.name)).toEqual(['Carlos Lima'])
    expect(await suggestions(biz, 'Cliente')).toEqual([])
    expect(await suggestions(biz, 'c')).toEqual([]) // pelo menos 2 letras
    expect((await suggestions(other, 'car')).map((c) => c.name)).toEqual(['Carla Rocha'])
  })

  it('nome e celular do cliente sem login não aparecem nas rotas públicas', async () => {
    const biz = await createBusinessWithTeam()
    await newBooking(biz, { client: walkIn('Joana Secreta', '41997776666') }).expect(201)

    const pages = await Promise.all([
      api().get(`/public/establishments/${biz.slug}`),
      api().get(`/public/establishments/${biz.slug}/reviews`),
      api().get(`/public/establishments/${biz.slug}/availability`).query({ serviceId: biz.corte, date: '2026-12-08' }),
    ])
    for (const page of pages) {
      expect(page.text).not.toContain('Joana')
      expect(page.text).not.toContain('41997776666')
    }
  })
})

describe('cadastro sem login', () => {
  it('não consegue entrar no app', async () => {
    const biz = await createBusinessWithTeam()
    await newBooking(biz, { client: walkIn() }).expect(201)
    const user = await prisma.user.findFirstOrThrow({ where: { name: 'João da Silva' } })

    // Não tem email nem senha: nenhum login encontra esse cadastro
    expect(user.email).toBeNull()
    await api().post('/auth/login').send({ email: '', password: '' }).expect(400)
    await api().post('/auth/login').send({ email: 'null', password: 'null' }).expect(401)
  })

  it('não recebe lembretes', async () => {
    const biz = await createBusinessWithTeam()
    await newBooking(biz, { client: walkIn(), date: '2026-12-08', time: '10:00' }).expect(201)
    const user = await prisma.user.findFirstOrThrow({ where: { name: 'João da Silva' } })
    // Mesmo com um aparelho registrado à força no banco, nada é enviado
    await prisma.pushSubscription.create({
      data: { userId: user.id, endpoint: 'https://push.example/1', p256dh: 'x', auth: 'y' },
    })
    // Uma conta de verdade no mesmo horário (com a Ana) recebe: a janela do lembrete está valendo
    const account = await createClient()
    await book(account.token, { serviceId: biz.corte, professionalId: biz.ana, date: '2026-12-08', time: '10:00' }).expect(201)
    await prisma.pushSubscription.create({
      data: { userId: account.user.id, endpoint: 'https://push.example/2', p256dh: 'x', auth: 'y' },
    })

    const sentTo: string[] = []
    const report = await sendDueReminders(new Date('2026-12-07T14:00:00Z'), async (target) => {
      sentTo.push((target as { endpoint: string }).endpoint)
    })
    expect(report.reminders).toBe(1)
    expect(sentTo).toEqual(['https://push.example/2'])
  })

  it('as regras do cadastro normal não mudam (email, senha e CPF obrigatórios)', async () => {
    const res = await api().post('/auth/register/client').send({ name: 'Sem Dados', phone: '41999990000' }).expect(400)
    expect(Object.keys(res.body.fieldErrors)).toEqual(expect.arrayContaining(['email', 'cpf', 'password']))

    // No banco: uma conta normal sem email ou senha é recusada (só o cadastro sem login fica sem eles)
    await expect(prisma.user.create({ data: { name: 'X', passwordHash: 'h', role: 'CLIENT' } })).rejects.toThrow()
    await expect(prisma.user.create({ data: { name: 'X', email: 'x@x.com', role: 'CLIENT' } })).rejects.toThrow()
    // E o cadastro sem login não pode ter email, senha nem CPF
    const biz = await createBusinessWithTeam()
    const establishment = await prisma.establishment.findUniqueOrThrow({ where: { slug: biz.slug } })
    await expect(
      prisma.user.create({
        data: { name: 'X', phone: '41999990000', cpf: newCpf(), createdByEstablishmentId: establishment.id },
      }),
    ).rejects.toThrow()

    // E o cadastro normal continua funcionando
    await createClient()
  })
})

describe('entra no Resumo', () => {
  it('conta como atendimento e faturamento como os outros', async () => {
    const biz = await createBusinessWithTeam()
    // Chegou agora: encaixe às 09:00 de hoje, já terminado às 09:30
    await newBooking(biz, { client: walkIn(), date: '2026-12-07', time: '09:00', custom: true }).expect(201)
    const report = await api().get('/owner/reports').query({ period: 'today' }).set(biz.auth).expect(200)
    expect(report.body.totals).toMatchObject({ attended: 1, servicesCents: 4500 })
  })
})
