import { randomUUID } from 'node:crypto'
import { cpf } from 'cpf-cnpj-validator'
import type { AppointmentStatus, PrismaClient, SubscriptionStatus } from '../generated/prisma/client.js'
import { hashPassword } from '../lib/password.js'
import { totalDuration } from '../lib/appointment-services.js'
import { addMonths, weekOf } from '../lib/plans.js'
import { addDays, minutesToTime, nowInZone, timeToMinutes, weekdayOf, zonedToUtc } from '../lib/timezone.js'
import { addressKey } from '../lib/geocoding.js'
import {
  DEMO_CLIENT_EMAIL,
  DEMO_COVER_URL,
  DEMO_DOMAIN,
  DEMO_LOGO_URL,
  DEMO_NAME,
  DEMO_OWNER_EMAIL,
  DEMO_PASSWORD,
  DEMO_SLUG,
} from './demo-accounts.js'
import { seedFictional } from './seed-fictional.js'

// Demo data: a complete (fictional) barbershop, with bookings spread around
// TODAY (so they never get old), plus fictional businesses around Curitiba for
// the search (seed-fictional.ts). Every demo account uses the @kortaki.demo
// domain: running again deletes only those accounts and the /barbearia-demo
// business, and creates everything anew. Nothing is created on Stripe (the
// demo subscriptions only exist in the database).


const TIMEZONE = 'America/Sao_Paulo'

/** History from about 3 months ago (the owner's "Resumo" has something to show), bookings up to 2 weeks ahead. */
const PAST_DAYS = 91
const FUTURE_DAYS = 13

type Hours = { opensAt: string; closesAt: string; breakStartsAt: string | null; breakEndsAt: string | null }

/** 0 = Sunday (closed) ... 6 = Saturday (shorter, no lunch break). */
const WEEK: Record<number, Hours | null> = {
  0: null,
  1: { opensAt: '09:00', closesAt: '19:00', breakStartsAt: '12:00', breakEndsAt: '13:00' },
  2: { opensAt: '09:00', closesAt: '19:00', breakStartsAt: '12:00', breakEndsAt: '13:00' },
  3: { opensAt: '09:00', closesAt: '19:00', breakStartsAt: '12:00', breakEndsAt: '13:00' },
  4: { opensAt: '09:00', closesAt: '19:00', breakStartsAt: '12:00', breakEndsAt: '13:00' },
  5: { opensAt: '09:00', closesAt: '19:00', breakStartsAt: '12:00', breakEndsAt: '13:00' },
  6: { opensAt: '08:00', closesAt: '16:00', breakStartsAt: null, breakEndsAt: null },
}

// cleanupMinutes: part of the duration for sweeping the hair, cleaning the
// chair and the tools. With several services together, it only counts on the
// last (haircut 30 + beard 20 = 45 min, not 50).
const SERVICES = [
  { key: 'corte', name: 'Corte masculino', priceCents: 4000, durationMinutes: 30, cleanupMinutes: 5, weight: 5,
    description: 'Na máquina ou na tesoura, com lavagem e finalização.' },
  { key: 'barba', name: 'Barba', priceCents: 3000, durationMinutes: 20, cleanupMinutes: 5, weight: 3,
    description: 'Toalha quente, navalha e hidratação.' },
  { key: 'sobrancelha', name: 'Sobrancelha', priceCents: 1500, durationMinutes: 10, cleanupMinutes: 2, weight: 1,
    description: 'Limpeza e alinhamento na navalha.' },
  { key: 'infantil', name: 'Corte infantil', priceCents: 3500, durationMinutes: 30, cleanupMinutes: 5, weight: 1,
    description: 'Para crianças de até 12 anos.' },
  { key: 'pigmentacao', name: 'Pigmentação de barba', priceCents: 3500, durationMinutes: 30, cleanupMinutes: 5,
    weight: 1, description: 'Preenche falhas e realça o contorno da barba.' },
] as const

type ServiceKey = (typeof SERVICES)[number]['key']
type ServiceSeed = (typeof SERVICES)[number]

/** Some clients add a second service (one booking, two services): haircut + beard is the most common. */
const EXTRAS: Partial<Record<ServiceKey, ServiceKey[]>> = {
  corte: ['barba', 'barba', 'sobrancelha'],
  barba: ['pigmentacao', 'sobrancelha'],
}
const EXTRA_CHANCE = 0.3

/** In the business's list order (by name, the same as the page): it decides "the last" service. */
const byName = (a: ServiceSeed, b: ServiceSeed) => a.name.localeCompare(b.name, 'pt-BR')

/** Everyone does every service. */
const PROFESSIONALS: { name: string; phone: string }[] = [
  { name: 'Rafael', phone: '41900000001' },
  { name: 'Bruno', phone: '41900000002' },
  { name: 'Diego', phone: '41900000003' },
]

// Other clients (25 first names x 8 last names = 200 people), so the owner's
// schedule has different names and each person comes back at most once a week.
const FIRST_NAMES = [
  'Pedro', 'Gabriel', 'João', 'Matheus', 'Felipe', 'Thiago', 'André', 'Carlos', 'Vinícius', 'Gustavo',
  'Rodrigo', 'Leonardo', 'Eduardo', 'Marcelo', 'Daniel', 'Henrique', 'Caio', 'Igor', 'Otávio', 'Renato',
  'Samuel', 'Arthur', 'Heitor', 'Murilo', 'Enzo',
]
const LAST_NAMES = ['Santos', 'Oliveira', 'Souza', 'Lima', 'Ferreira', 'Rocha', 'Ribeiro', 'Martins']
const OTHER_CLIENTS = LAST_NAMES.flatMap((last) => FIRST_NAMES.map((first) => `${first} ${last}`))
const DAYS_BETWEEN_VISITS = 7

/** Same "random" numbers every run (easier to compare and to test). */
function createRandom(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Some weekdays are busier: Friday and Saturday the most, Monday the least. */
const WEEKDAY_BUSY: Record<number, number> = { 1: 0.75, 2: 0.9, 3: 0.95, 4: 1, 5: 1.15, 6: 1.25 }

/**
 * How full the schedule is: busy in the past and the next days, emptier
 * further ahead. The business grew a little over the last 3 months.
 */
function occupancy(dayOffset: number, weekday: number) {
  const busy = WEEKDAY_BUSY[weekday] ?? 1
  if (dayOffset <= 0) return Math.min(0.85, 0.6 * busy * (1 + dayOffset / (PAST_DAYS * 4)))
  return Math.max(0.15, 0.6 * busy - dayOffset * 0.035)
}

type Planned = {
  professional: number
  /** 1 or 2 services, in the business's list order */
  services: ServiceSeed[]
  day: string
  dayOffset: number
  start: number // minutes since midnight
  startsAt: Date
  endsAt: Date
  status: AppointmentStatus
  client: number // index in the clients list; 0 = main demo client
  /** Booked by the owner on the schedule (a client without login, who called or walked in) */
  bookedByOwner?: boolean
}

/**
 * Clients without login: only name and mobile, created by the business when the
 * owner books for them on the schedule. They never log in nor review.
 */
const NO_LOGIN_CLIENTS = [
  'Seu Antônio', 'Jorge Mendes', 'Paulo Cardoso', 'Ricardo Nunes', 'Sérgio Pires', 'Fábio Dias', 'Wagner Costa', 'Luiz Teixeira',
]
/** About 1 in 12 bookings was made by the owner (phone, WhatsApp or walk-in). */
const OWNER_BOOKED_EVERY = 12

/** Deletes every demo account and everything that belongs to them. Other accounts are not touched. */
export async function deleteDemoData(prisma: PrismaClient) {
  const demoUsers = await prisma.user.findMany({
    where: { email: { endsWith: DEMO_DOMAIN } },
    select: { id: true },
  })
  const userIds = demoUsers.map((u) => u.id)
  const establishments = await prisma.establishment.findMany({
    where: { ownerId: { in: userIds } },
    select: { id: true },
  })

  await prisma.$transaction([
    // Bookings first: they point to services, professionals and clients
    prisma.appointment.deleteMany({
      where: {
        OR: [{ establishmentId: { in: establishments.map((e) => e.id) } }, { clientId: { in: userIds } }],
      },
    }),
    // Plans before services: a service in a plan can't be deleted (plan items,
    // and the subscriptions, go together with the plan)
    prisma.plan.deleteMany({ where: { establishmentId: { in: establishments.map((e) => e.id) } } }),
    // Deleting the owner also deletes the establishment, services, team and hours
    prisma.user.deleteMany({ where: { id: { in: userIds } } }),
  ])

  return { users: userIds.length }
}

/** A valid CPF (made by the package) that no real account uses. */
async function freeCpf(prisma: PrismaClient): Promise<string> {
  for (;;) {
    const candidate = cpf.generate()
    const taken = await prisma.user.findUnique({ where: { cpf: candidate }, select: { id: true } })
    if (!taken) return candidate
  }
}

/** Creates the demo barbershop from scratch. `now` decides what is past and what is future. */
export async function seedDemo(prisma: PrismaClient, now = new Date()) {
  // The demo link must not take the place of a real business
  const slugOwner = await prisma.establishment.findUnique({
    where: { slug: DEMO_SLUG },
    select: { owner: { select: { email: true } } },
  })
  if (slugOwner && !slugOwner.owner.email?.endsWith(DEMO_DOMAIN)) {
    throw new Error(`O link "${DEMO_SLUG}" já é de um estabelecimento de verdade (${slugOwner.owner.email}).`)
  }

  await deleteDemoData(prisma)

  const random = createRandom(20261207)
  const passwordHash = await hashPassword(DEMO_PASSWORD)

  // ─── Accounts ───
  const demoCpf = await freeCpf(prisma)
  const owner = await prisma.user.create({
    data: { name: 'Rafael Andrade', email: DEMO_OWNER_EMAIL, phone: '41900000001', passwordHash, role: 'OWNER' },
  })
  // Index 0 is the demo client from the README; the others only appear in the schedule
  const clientEmails = [DEMO_CLIENT_EMAIL, ...OTHER_CLIENTS.map((_, i) => `cliente${i + 2}${DEMO_DOMAIN}`)]
  await prisma.user.createMany({
    data: ['Cliente Demonstrativo', ...OTHER_CLIENTS].map((name, i) => ({
      name,
      email: clientEmails[i],
      phone: `4190002${String(i).padStart(4, '0')}`,
      // The demo client can book (accounts without CPF can't); the others only appear in the schedule
      cpf: i === 0 ? demoCpf : null,
      passwordHash,
      role: 'CLIENT' as const,
    })),
  })
  const createdClients = await prisma.user.findMany({
    where: { email: { in: clientEmails } },
    select: { id: true, email: true },
  })
  const clients = clientEmails.map((email) => createdClients.find((c) => c.email === email)!)

  // ─── Establishment, hours, services and team ───
  const establishment = await prisma.establishment.create({
    data: {
      ownerId: owner.id,
      name: DEMO_NAME,
      slug: DEMO_SLUG,
      description:
        'Barbearia de demonstração do Kortakí: os dados são fictícios. Explore à vontade, agende e veja como funciona.',
      // Fictional address and phones, in a valid format. On the demo page the
      // call, WhatsApp and map buttons don't open anything (they say it's fictional).
      street: 'Rua da Demonstração',
      number: '100',
      complement: 'Loja 1',
      neighborhood: 'Centro',
      city: 'Curitiba',
      state: 'PR',
      zipCode: '80000000',
      type: 'BARBERSHOP',
      isDemo: true,
      // Fixed position (Centro de Curitiba): never looked up, the address is fictional.
      // geocodedAddress = this address, so saving Ajustes without changing it keeps the pin
      latitude: -25.4297,
      longitude: -49.2711,
      geocodedAddress: addressKey({
        zipCode: '80000000',
        street: 'Rua da Demonstração',
        number: '100',
        neighborhood: 'Centro',
        city: 'Curitiba',
        state: 'PR',
      }),
      timezone: TIMEZONE,
      // Files of the web app (apps/web/public/demo): never disappear with a restore
      logoUrl: DEMO_LOGO_URL,
      coverUrl: DEMO_COVER_URL,
      // Fictional profiles (".demo") and a reserved example domain: no real account is linked
      instagram: 'barbeariademonstrativa.demo',
      facebook: 'barbeariademonstrativa.demo',
      tiktok: 'barbeariademonstrativa.demo',
      website: 'https://www.example.com',
      contacts: {
        create: [
          { position: 1, phone: '4130000000', type: 'LANDLINE' },
          { position: 2, phone: '41900000000', type: 'MOBILE', whatsapp: true },
        ],
      },
    },
  })

  await prisma.businessHour.createMany({
    data: Object.entries(WEEK).flatMap(([weekday, hours]) =>
      hours ? [{ establishmentId: establishment.id, weekday: Number(weekday), ...hours }] : [],
    ),
  })

  const serviceIds = {} as Record<ServiceKey, string>
  for (const { key, weight: _weight, ...service } of SERVICES) {
    serviceIds[key] = (await prisma.service.create({ data: { ...service, establishmentId: establishment.id } })).id
  }

  const professionalIds: string[] = []
  for (const pro of PROFESSIONALS) {
    const created = await prisma.professional.create({
      data: {
        establishmentId: establishment.id,
        name: pro.name,
        phone: pro.phone,
        services: { connect: SERVICES.map(({ key }) => ({ id: serviceIds[key] })) },
      },
    })
    professionalIds.push(created.id)
  }

  // ─── Bookings around today ───
  const today = nowInZone(now, TIMEZONE).date
  const planned: Planned[] = []
  /** When each client already comes, so nobody is in two chairs at once (or every day) */
  const clientBusy = new Map<number, { startsAt: Date; endsAt: Date }[]>()

  function pickFreeClient(startsAt: Date, endsAt: Date) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const client = 1 + Math.floor(random() * OTHER_CLIENTS.length)
      const busy = clientBusy.get(client) ?? []
      // Nobody gets a haircut every day: at most one visit a week
      const tooSoon = busy.some(
        (b) => Math.abs(b.startsAt.getTime() - startsAt.getTime()) < DAYS_BETWEEN_VISITS * 86_400_000,
      )
      if (!tooSoon) {
        clientBusy.set(client, [...busy, { startsAt, endsAt }])
        return client
      }
    }
    return null
  }

  for (let dayOffset = -PAST_DAYS; dayOffset <= FUTURE_DAYS; dayOffset++) {
    const day = addDays(today, dayOffset)
    const hours = WEEK[weekdayOf(day)]
    if (!hours) continue

    const opens = timeToMinutes(hours.opensAt)
    const closes = timeToMinutes(hours.closesAt)
    const lunch = hours.breakStartsAt
      ? { start: timeToMinutes(hours.breakStartsAt), end: timeToMinutes(hours.breakEndsAt!) }
      : null

    PROFESSIONALS.forEach((_pro, professional) => {
      let t = opens

      while (t < closes) {
        if (lunch && t >= lunch.start && t < lunch.end) {
          t = lunch.end
          continue
        }
        if (random() >= occupancy(dayOffset, weekdayOf(day))) {
          t += 30 // free time
          continue
        }

        const main = pickWeighted(SERVICES, random)
        const extras = EXTRAS[main.key] ?? []
        const extraKey = extras.length && random() < EXTRA_CHANCE ? extras[Math.floor(random() * extras.length)] : null
        const extra = SERVICES.find((s) => s.key === extraKey)
        const services = extra ? [main, extra].sort(byName) : [main]
        const end = t + totalDuration(services)
        const crossesLunch = lunch && t < lunch.end && end > lunch.start
        if (end > closes || crossesLunch) {
          t += 15
          continue
        }

        const startsAt = zonedToUtc(day, minutesToTime(t), TIMEZONE)
        const endsAt = zonedToUtc(day, minutesToTime(end), TIMEZONE)
        const client = pickFreeClient(startsAt, endsAt)
        if (client === null) {
          t += 30 // every client is busy around this time: leave it free
          continue
        }
        planned.push({
          professional,
          services,
          day,
          dayOffset,
          start: t,
          startsAt,
          endsAt,
          status: pickStatus(startsAt, endsAt, now, dayOffset, random),
          client,
        })
        t = end
      }
    })
  }

  giveSomeToMainClient(planned, now)

  // Some bookings were made by the owner, for clients without login (never the demo client's)
  const noLoginClients = await Promise.all(
    NO_LOGIN_CLIENTS.map((name, i) =>
      prisma.user.create({
        data: {
          name,
          phone: `4190003${String(i).padStart(4, '0')}`,
          role: 'CLIENT',
          createdByEstablishmentId: establishment.id,
        },
        select: { id: true },
      }),
    ),
  )
  const firstNoLogin = clients.length
  clients.push(...noLoginClients.map((c) => ({ ...c, email: null })))
  planned.forEach((p, i) => {
    if (p.client !== 0 && i % OWNER_BOOKED_EVERY === 5) {
      p.client = firstNoLogin + (i % NO_LOGIN_CLIENTS.length)
      p.bookedByOwner = true
    }
  })

  // ─── Subscription plans and who subscribes ───
  const planIds = {} as Record<PlanKey, string>
  for (const plan of PLANS) {
    const created = await prisma.plan.create({
      data: {
        establishmentId: establishment.id,
        name: plan.name,
        description: plan.description,
        priceCents: plan.priceCents,
        items: {
          create: plan.items.map((item) => ({
            serviceId: serviceIds[item.service],
            quantityPerMonth: item.quantityPerMonth,
            maxPerWeek: item.maxPerWeek ?? null,
          })),
        },
      },
    })
    planIds[plan.key] = created.id
  }

  const subscriptions = SUBSCRIBERS.map((s, i) => {
    const start = zonedToUtc(addDays(today, -s.daysAgo), '09:00', TIMEZONE)
    // Every month paid so far (the most recent first). "Pagamento pendente":
    // the current month wasn't paid, only the ones before it.
    const paid = Array.from({ length: s.months }, (_, k) => {
      const periodStart = addMonths(start, -(k + (s.status === 'PAST_DUE' ? 1 : 0)))
      return { start: periodStart, end: addMonths(periodStart, 1) }
    }).filter((p) => p.start <= now)
    return { ...s, id: randomUUID(), index: i, start, end: addMonths(start, 1), paid }
  })
  await prisma.subscription.createMany({
    data: subscriptions.map((s) => ({
      id: s.id,
      planId: planIds[s.plan],
      clientId: clients[s.client].id,
      establishmentId: establishment.id,
      status: s.status,
      cancelAtPeriodEnd: s.cancelAtPeriodEnd ?? false,
      // Demo only: these subscriptions don't exist on Stripe (cancelling only changes the database)
      stripeSubscriptionId: `demo_sub_${s.index + 1}`,
      priceCents: PLANS.find((p) => p.key === s.plan)!.priceCents,
      currentPeriodStart: s.start,
      currentPeriodEnd: s.end,
      createdAt: s.paid.at(-1)?.start ?? s.start,
    })),
  })
  // The monthly payments (as if confirmed by Stripe), for "faturamento de planos"
  const plansPrice = Object.fromEntries(PLANS.map((p) => [p.key, p.priceCents])) as Record<PlanKey, number>
  await prisma.planPayment.createMany({
    data: subscriptions.flatMap((s) =>
      s.paid.map((period, k) => ({
        establishmentId: establishment.id,
        subscriptionId: s.id,
        stripeInvoiceId: `demo_in_${s.index + 1}_${k + 1}`,
        amountCents: plansPrice[s.plan],
        paidAt: period.start,
      })),
    ),
  })
  const coveredBy = coverPlannedBookings(planned, subscriptions)

  // Ids made here, so the reviews below can point to the bookings
  const appointmentIds = planned.map(() => randomUUID())
  await prisma.appointment.createMany({
    data: planned.map((p, i) => ({
      id: appointmentIds[i],
      establishmentId: establishment.id,
      clientId: clients[p.client].id,
      professionalId: professionalIds[p.professional],
      startsAt: p.startsAt,
      endsAt: p.endsAt,
      status: p.status,
      bookedByOwner: p.bookedByOwner ?? false,
      // Booked some days before (never in the future)
      createdAt: new Date(Math.min(now.getTime(), p.startsAt.getTime() - (1 + p.start % 4) * 86_400_000)),
    })),
  })
  await prisma.appointmentService.createMany({
    data: planned.flatMap((p, i) =>
      p.services.map((service, position) => ({
        appointmentId: appointmentIds[i],
        serviceId: serviceIds[service.key],
        position: position + 1,
        priceCents: service.priceCents,
        subscriptionId: coveredBy.get(coverKey(i, service.key)) ?? null,
      })),
    ),
  })

  // ─── Reviews of past services ───
  const reviews = planReviews(planned, now)
  await prisma.review.createMany({
    data: reviews.map((r) => ({
      appointmentId: appointmentIds[r.index],
      establishmentId: establishment.id,
      clientId: clients[planned[r.index].client].id,
      rating: r.rating,
      comment: r.comment,
      reply: r.reply,
      repliedAt: r.repliedAt,
      createdAt: r.createdAt,
    })),
  })

  // ─── Fictional businesses for the search (their reviews come from the other demo clients) ───
  const fictional = await seedFictional(
    prisma,
    // Only clients with an account (index 1 up to the emails): clients without login never review
    clients.slice(1, clientEmails.length).map((c) => c.id),
    now,
  )

  return {
    slug: DEMO_SLUG,
    fictional,
    ownerBooked: planned.filter((p) => p.bookedByOwner).length,
    planPayments: subscriptions.reduce((sum, s) => sum + s.paid.length, 0),
    clients: clientEmails.length,
    appointments: planned.length,
    reviews: reviews.length,
    plans: PLANS.length,
    /** Bookings with at least one service covered by a plan */
    covered: new Set([...coveredBy.keys()].map((key) => key.split(':')[0])).size,
    /** Bookings with more than one service */
    multiService: planned.filter((p) => p.services.length > 1).length,
    upcoming: planned.filter((p) => p.endsAt > now && p.status === 'CONFIRMED').length,
  }
}

function pickWeighted<T extends { weight: number }>(options: readonly T[], random: () => number): T {
  const total = options.reduce((sum, o) => sum + o.weight, 0)
  let r = random() * total
  for (const option of options) {
    r -= option.weight
    if (r < 0) return option
  }
  return options[options.length - 1]
}

function pickStatus(startsAt: Date, endsAt: Date, now: Date, dayOffset: number, random: () => number): AppointmentStatus {
  const r = random()
  if (endsAt <= now) {
    // Today the owner hasn't marked everything yet: shows the "Concluído" buttons
    if (dayOffset === 0) return r < 0.5 ? 'COMPLETED' : 'CONFIRMED'
    if (r < 0.06) return 'CANCELLED'
    if (r < 0.12) return 'NO_SHOW'
    return 'COMPLETED'
  }
  if (startsAt <= now) return 'CONFIRMED' // happening now
  return r < 0.07 ? 'CANCELLED' : 'CONFIRMED'
}

/**
 * The demo client (the one in the README) gets a few bookings of their own:
 * 2 coming up and 3 in the history (one of them cancelled).
 */
function giveSomeToMainClient(planned: Planned[], now: Date) {
  const adult = (p: Planned) => p.services.every((s) => s.key !== 'infantil')
  const take = (filter: (p: Planned) => boolean) => {
    const found = planned.find((p) => p.client !== 0 && adult(p) && filter(p))
    if (found) found.client = 0
    return found
  }

  // Coming up: tomorrow (or the next open day) and a few days later, this one
  // with two services (e.g. haircut + beard)
  const first = take((p) => p.dayOffset >= 1 && p.status === 'CONFIRMED' && p.start >= timeToMinutes('10:00'))
  take(
    (p) =>
      p.dayOffset >= (first?.dayOffset ?? 1) + 3 && p.status === 'CONFIRMED' && p.professional === 0 && p.services.length > 1,
  )

  // History, most recent first
  const past = [...planned].reverse()
  const pastFind = (filter: (p: Planned) => boolean) => {
    const found = past.find((p) => p.client !== 0 && adult(p) && p.endsAt <= now && p.dayOffset < 0 && filter(p))
    if (found) found.client = 0
  }
  pastFind((p) => p.status === 'COMPLETED' && p.dayOffset <= -5 && p.services.length > 1)
  pastFind((p) => p.status === 'CANCELLED')
  pastFind((p) => p.status === 'COMPLETED' && p.dayOffset <= -15)
}

// ─── Reviews ─────────────────────────────────────────────

/** Mostly good, a few bad ones (with a reply from the owner). */
const RATING_WEIGHTS = [
  { rating: 5, weight: 55 },
  { rating: 4, weight: 27 },
  { rating: 3, weight: 10 },
  { rating: 2, weight: 5 },
  { rating: 1, weight: 3 },
]

const COMMENTS: Record<number, string[]> = {
  5: [
    'Melhor barbearia de Curitiba! Atendimento nota 10.',
    'Corte impecável, saí de lá outro homem. Recomendo demais.',
    'Ambiente top, café bom e o barbeiro super caprichoso.',
    'Pontuais e atenciosos. Já marquei o próximo.',
    'A barba ficou perfeita, toalha quente faz toda a diferença.',
    'Levei meu filho e ele adorou. Muito paciente com criança.',
  ],
  4: [
    'Gostei bastante do corte, só esperei uns 10 minutos.',
    'Bom atendimento e preço justo.',
    'Ficou muito bom, voltarei com certeza.',
    'Ótimo serviço, só achei o lugar um pouco barulhento.',
  ],
  3: ['Corte ok, mas ficou um pouco diferente do que pedi.', 'Atendimento bom, mas atrasou para começar.'],
  2: ['Esperei mais de 20 minutos além do horário marcado.', 'A barba ficou irregular de um lado.'],
  1: ['Cheguei no horário e não tinha ninguém para me atender.'],
}

const REPLIES: Record<number, string[]> = {
  5: ['Valeu demais pela confiança! Te esperamos na próxima.', 'Obrigado! Ficamos felizes que gostou.'],
  4: ['Obrigado pelo retorno! Vamos melhorar esse detalhe.', 'Valeu! Até a próxima.'],
  3: ['Obrigado pelo retorno. Na próxima, fale com o barbeiro durante o corte que a gente ajusta na hora.'],
  2: ['Sentimos muito pelo atraso. Já reorganizamos a agenda para não acontecer de novo.'],
  1: ['Pedimos desculpas! Entre em contato pelo WhatsApp que vamos resolver e oferecer um corte por nossa conta.'],
}

type PlannedReview = {
  index: number // in the planned list
  rating: number
  comment: string | null
  reply: string | null
  repliedAt: Date | null
  createdAt: Date
}

/**
 * About 1 in 7 completed services gets a review. The demo client reviewed an
 * older visit (with a reply) and still has the most recent one to review,
 * so the "Como foi seu atendimento?" card shows on their home.
 */
function planReviews(planned: Planned[], now: Date): PlannedReview[] {
  const random = createRandom(20261214) // its own sequence: doesn't change the bookings
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)]
  const hours = (date: Date, h: number) => new Date(Math.min(now.getTime(), date.getTime() + h * 3_600_000))

  const reviews: PlannedReview[] = []
  const mainClientVisits = planned
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => p.client === 0 && p.status === 'COMPLETED')
    .sort((a, b) => a.p.startsAt.getTime() - b.p.startsAt.getTime())

  planned.forEach((p, index) => {
    // Clients without login don't review
    if (p.status !== 'COMPLETED' || p.client === 0 || p.bookedByOwner || random() >= 0.15) return
    const rating = pickWeighted(RATING_WEIGHTS, random).rating
    const comment = random() < 0.7 ? pick(COMMENTS[rating]) : null
    // The owner always answers the bad ones and about half of the others
    const replied = rating <= 3 || random() < 0.45
    const createdAt = hours(p.endsAt, 1 + Math.floor(random() * 30))
    reviews.push({
      index,
      rating,
      comment,
      reply: replied ? pick(REPLIES[rating]) : null,
      repliedAt: replied ? hours(createdAt, 2 + Math.floor(random() * 20)) : null,
      createdAt,
    })
  })

  // The demo client's oldest completed visit (the newest one stays waiting for a review)
  if (mainClientVisits.length >= 2) {
    const { p, index } = mainClientVisits[0]
    const createdAt = hours(p.endsAt, 3)
    reviews.push({
      index,
      rating: 5,
      comment: 'O Rafael manda muito bem no degradê. Ambiente tranquilo e pontual.',
      reply: 'Valeu pela visita! Te esperamos na próxima.',
      repliedAt: hours(createdAt, 5),
      createdAt,
    })
  }

  return reviews
}

// ─── Subscription plans ──────────────────────────────────

type PlanItemSeed = { service: ServiceKey; quantityPerMonth: number | null; maxPerWeek?: number }

const PLANS = [
  {
    key: 'corte',
    name: 'Plano Corte',
    description: '4 cortes masculinos por mês.',
    priceCents: 7990,
    items: [{ service: 'corte', quantityPerMonth: 4 }] as PlanItemSeed[],
  },
  {
    key: 'corteBarba',
    name: 'Plano Corte e Barba',
    description: '4 cortes masculinos e 4 barbas por mês.',
    priceCents: 12990,
    items: [
      { service: 'corte', quantityPerMonth: 4 },
      { service: 'barba', quantityPerMonth: 4 },
    ] as PlanItemSeed[],
  },
] as const

type PlanKey = (typeof PLANS)[number]['key']

type SubscriberSeed = {
  client: number // index in the clients list; 0 = main demo client
  plan: PlanKey
  status: SubscriptionStatus
  daysAgo: number // when the current paid period started
  /** How many months were paid (the current one included, except when the payment is pending) */
  months: number
  cancelAtPeriodEnd?: boolean
}

/** The demo client has "Plano Corte e Barba"; the others show every situation on the owner's list. */
const SUBSCRIBERS: SubscriberSeed[] = [
  { client: 0, plan: 'corteBarba', status: 'ACTIVE', daysAgo: 10, months: 3 },
  { client: 1, plan: 'corte', status: 'ACTIVE', daysAgo: 3, months: 1 },
  { client: 2, plan: 'corte', status: 'ACTIVE', daysAgo: 17, months: 3 },
  { client: 3, plan: 'corte', status: 'ACTIVE', daysAgo: 25, months: 2, cancelAtPeriodEnd: true },
  { client: 4, plan: 'corte', status: 'PAST_DUE', daysAgo: 31, months: 3 },
  { client: 5, plan: 'corteBarba', status: 'ACTIVE', daysAgo: 8, months: 2 },
  { client: 6, plan: 'corteBarba', status: 'CANCELED', daysAgo: 40, months: 2 },
  { client: 7, plan: 'corteBarba', status: 'ACTIVE', daysAgo: 12, months: 4 },
  { client: 8, plan: 'corteBarba', status: 'ACTIVE', daysAgo: 20, months: 1 },
  { client: 9, plan: 'corte', status: 'ACTIVE', daysAgo: 5, months: 2 },
  { client: 10, plan: 'corteBarba', status: 'ACTIVE', daysAgo: 22, months: 3 },
]

/** Key of one service of one booking, in the map of coverPlannedBookings. */
const coverKey = (index: number, service: ServiceKey) => `${index}:${service}`

/**
 * Marks the services of the subscribers' bookings in each PAID month as
 * covered by the plan, following its limits (per month and per week). Each
 * service spends a use of its own item. Returns coverKey -> subscription id.
 */
function coverPlannedBookings(
  planned: Planned[],
  subscriptions: (SubscriberSeed & { id: string; paid: { start: Date; end: Date }[] })[],
): Map<string, string> {
  const covered = new Map<string, string>()

  for (const sub of subscriptions) {
    const plan = PLANS.find((p) => p.key === sub.plan)!
    for (const month of sub.paid) {
      const usedInMonth = new Map<ServiceKey, number>()
      const usedInWeek = new Map<string, number>()

      planned
        .map((p, index) => ({ p, index }))
        .filter(
          ({ p }) =>
            p.client === sub.client && p.status !== 'CANCELLED' && p.startsAt >= month.start && p.startsAt < month.end,
        )
        .sort((a, b) => a.p.startsAt.getTime() - b.p.startsAt.getTime())
        .forEach(({ p, index }) => {
          for (const service of p.services) {
            const item = plan.items.find((i) => i.service === service.key)
            if (!item) continue
            if (item.quantityPerMonth !== null) {
              const used = usedInMonth.get(item.service) ?? 0
              if (used >= item.quantityPerMonth) continue
              usedInMonth.set(item.service, used + 1)
            } else if (item.maxPerWeek) {
              const key = `${item.service}:${weekOf(p.startsAt, TIMEZONE).start.toISOString()}`
              const used = usedInWeek.get(key) ?? 0
              if (used >= item.maxPerWeek) continue
              usedInWeek.set(key, used + 1)
            }
            covered.set(coverKey(index, service.key), sub.id)
          }
        })
    }
  }
  return covered
}
