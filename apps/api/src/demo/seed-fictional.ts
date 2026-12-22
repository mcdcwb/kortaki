import { randomUUID } from 'node:crypto'
import type { EstablishmentType, PrismaClient } from '../generated/prisma/client.js'
import { addressKey } from '../lib/geocoding.js'
import { hashPassword } from '../lib/password.js'
import { addDays, minutesToTime, nowInZone, zonedToUtc } from '../lib/timezone.js'
import { DEMO_DOMAIN } from './demo-accounts.js'

// Fictional businesses spread around Curitiba, so the search (list and map) has something to show.
// - is_demo: the search shows "Demonstração" and nobody books there (the page points to the demo
//   barbershop). Their owners use the @kortaki.demo domain, so recreating the demo deletes them too.
// - The owners' password is random and never shown: nobody logs in as them.
// - Positions are fixed (approximate center of each neighborhood): never looked up.

const TIMEZONE = 'America/Sao_Paulo'
const STREET = 'Rua da Demonstração'
const ZIP_CODE = '80000000'

type ServiceSeed = { name: string; priceCents: number; durationMinutes: number; description: string }

/** What each type offers (prices are multiplied by each business's `price`). */
const SERVICES: Record<EstablishmentType, ServiceSeed[]> = {
  BARBERSHOP: [
    { name: 'Corte masculino', priceCents: 4000, durationMinutes: 30, description: 'Máquina ou tesoura, com lavagem.' },
    { name: 'Barba', priceCents: 3000, durationMinutes: 20, description: 'Toalha quente e navalha.' },
    { name: 'Sobrancelha', priceCents: 1500, durationMinutes: 10, description: 'Alinhamento na navalha.' },
  ],
  HAIRDRESSER: [
    { name: 'Corte feminino', priceCents: 6000, durationMinutes: 45, description: 'Com lavagem e finalização.' },
    { name: 'Corte masculino', priceCents: 3500, durationMinutes: 30, description: 'Na tesoura ou na máquina.' },
    { name: 'Corte infantil', priceCents: 3000, durationMinutes: 30, description: 'Para crianças de até 12 anos.' },
    { name: 'Escova', priceCents: 4500, durationMinutes: 40, description: 'Lisa ou modelada.' },
  ],
  BEAUTY_SALON: [
    { name: 'Corte feminino', priceCents: 8000, durationMinutes: 60, description: 'Com lavagem e finalização.' },
    { name: 'Escova', priceCents: 5500, durationMinutes: 45, description: 'Lisa ou modelada.' },
    { name: 'Coloração', priceCents: 18000, durationMinutes: 120, description: 'Tintura completa.' },
    { name: 'Hidratação', priceCents: 7000, durationMinutes: 40, description: 'Tratamento para os fios.' },
  ],
  NAIL_SALON: [
    { name: 'Manicure', priceCents: 3500, durationMinutes: 40, description: 'Cutilagem e esmaltação.' },
    { name: 'Pedicure', priceCents: 4000, durationMinutes: 45, description: 'Cutilagem e esmaltação.' },
    { name: 'Pé e mão', priceCents: 7000, durationMinutes: 80, description: 'Manicure e pedicure juntas.' },
    { name: 'Esmaltação em gel', priceCents: 9000, durationMinutes: 60, description: 'Dura até 3 semanas.' },
  ],
}

type FictionalSeed = {
  slug: string
  name: string
  type: EstablishmentType
  neighborhood: string
  latitude: number
  longitude: number
  /** Multiplies the type's prices (cheaper or pricier places) */
  price: number
  professionals: string[]
  /** How many reviews of each grade: [5, 4, 3, 2, 1 stars] */
  ratings: [number, number, number, number, number]
}

/**
 * Different types, prices and ratings, so every filter and order has something to show.
 * "Esmalteria Alto da XV" (5,0 with 2 reviews) shows the "Melhor avaliação" order not putting
 * a few perfect grades ahead of many good ones.
 */
export const FICTIONAL_ESTABLISHMENTS: FictionalSeed[] = [
  { slug: 'barbearia-batel-classica', name: 'Barbearia Batel Clássica', type: 'BARBERSHOP', neighborhood: 'Batel',
    latitude: -25.442, longitude: -49.29, price: 1.4, professionals: ['Lucas', 'Marcos'], ratings: [30, 9, 2, 1, 0] },
  { slug: 'studio-agua-verde-beleza', name: 'Studio Água Verde Beleza', type: 'BEAUTY_SALON', neighborhood: 'Água Verde',
    latitude: -25.451, longitude: -49.281, price: 1.1, professionals: ['Fernanda', 'Juliana'], ratings: [18, 10, 3, 0, 1] },
  { slug: 'esmalteria-juveve', name: 'Esmalteria Juvevê', type: 'NAIL_SALON', neighborhood: 'Juvevê',
    latitude: -25.417, longitude: -49.261, price: 1, professionals: ['Patrícia'], ratings: [12, 6, 1, 0, 0] },
  { slug: 'barbearia-do-cabral', name: 'Barbearia do Cabral', type: 'BARBERSHOP', neighborhood: 'Cabral',
    latitude: -25.406, longitude: -49.255, price: 0.8, professionals: ['Anderson'], ratings: [8, 8, 4, 2, 1] },
  { slug: 'salao-santa-felicidade', name: 'Salão Santa Felicidade', type: 'BEAUTY_SALON', neighborhood: 'Santa Felicidade',
    latitude: -25.4, longitude: -49.33, price: 0.9, professionals: ['Cláudia', 'Renata'], ratings: [25, 12, 4, 1, 0] },
  { slug: 'unhas-bigorrilho', name: 'Unhas Bigorrilho', type: 'NAIL_SALON', neighborhood: 'Bigorrilho',
    latitude: -25.433, longitude: -49.297, price: 1.3, professionals: ['Camila', 'Aline'], ratings: [9, 4, 0, 0, 0] },
  { slug: 'barbearia-portao', name: 'Barbearia Portão', type: 'BARBERSHOP', neighborhood: 'Portão',
    latitude: -25.476, longitude: -49.293, price: 0.7, professionals: ['Wellington', 'Douglas'], ratings: [5, 3, 1, 0, 0] },
  { slug: 'espaco-beleza-boqueirao', name: 'Espaço Beleza Boqueirão', type: 'BEAUTY_SALON', neighborhood: 'Boqueirão',
    latitude: -25.503, longitude: -49.242, price: 0.75, professionals: ['Simone'], ratings: [0, 0, 0, 0, 0] },
  { slug: 'esmalteria-alto-da-xv', name: 'Esmalteria Alto da XV', type: 'NAIL_SALON', neighborhood: 'Alto da XV',
    latitude: -25.43, longitude: -49.255, price: 1.1, professionals: ['Bianca'], ratings: [2, 0, 0, 0, 0] },
  { slug: 'cabeleireira-reboucas', name: 'Cabeleireira Rebouças', type: 'HAIRDRESSER', neighborhood: 'Rebouças',
    latitude: -25.443, longitude: -49.269, price: 1, professionals: ['Vanessa', 'Tiago'], ratings: [14, 7, 2, 0, 0] },
  { slug: 'barbearia-cristo-rei', name: 'Barbearia Cristo Rei', type: 'BARBERSHOP', neighborhood: 'Cristo Rei',
    latitude: -25.438, longitude: -49.249, price: 1, professionals: ['Fábio', 'Rogério'], ratings: [20, 14, 3, 1, 0] },
]

const HOURS = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  opensAt: weekday === 6 ? '08:00' : '09:00',
  closesAt: weekday === 6 ? '14:00' : '19:00',
  breakStartsAt: weekday === 6 ? null : '12:00',
  breakEndsAt: weekday === 6 ? null : '13:00',
}))

const COMMENTS: Record<number, string[]> = {
  5: ['Atendimento excelente, recomendo!', 'Saí muito satisfeito(a). Já marquei a próxima.', 'Capricho em cada detalhe.'],
  4: ['Gostei bastante, só atrasou um pouco.', 'Bom serviço e preço justo.'],
  3: ['Foi ok, mas esperava mais.'],
  2: ['Demorou bastante para começar.'],
  1: ['Não gostei do resultado.'],
}

/** R$ 47,30 -> R$ 47,00 (round prices, like a real menu) */
const roundPrice = (cents: number) => Math.round(cents / 500) * 500

/**
 * Creates the fictional businesses (after deleteDemoData removed the old ones).
 * `clientIds`: demo clients who "wrote" the reviews. A slug already taken by a real business is skipped.
 */
export async function seedFictional(prisma: PrismaClient, clientIds: string[], now: Date) {
  const taken = await prisma.establishment.findMany({
    where: { slug: { in: FICTIONAL_ESTABLISHMENTS.map((f) => f.slug) } },
    select: { slug: true },
  })
  const takenSlugs = new Set(taken.map((t) => t.slug))
  // Nobody knows this password: the owners only exist because a business needs one
  const passwordHash = await hashPassword(randomUUID())
  const today = nowInZone(now, TIMEZONE).date
  let created = 0
  let reviewCount = 0
  let reviewer = 0

  for (const [index, f] of FICTIONAL_ESTABLISHMENTS.entries()) {
    if (takenSlugs.has(f.slug)) continue

    const owner = await prisma.user.create({
      data: {
        name: `Responsável ${f.name}`,
        email: `ficticio-${f.slug}${DEMO_DOMAIN}`,
        phone: '41900000099',
        passwordHash,
        role: 'OWNER',
      },
    })
    const number = String(200 + index * 10)
    const establishment = await prisma.establishment.create({
      data: {
        ownerId: owner.id,
        name: f.name,
        slug: f.slug,
        description:
          'Estabelecimento fictício, para mostrar como a busca do Kortakí funciona. Para agendar de verdade na demonstração, use a Barbearia Demonstrativa.',
        street: STREET,
        number,
        neighborhood: f.neighborhood,
        city: 'Curitiba',
        state: 'PR',
        zipCode: ZIP_CODE,
        type: f.type,
        isDemo: true,
        latitude: f.latitude,
        longitude: f.longitude,
        geocodedAddress: addressKey({
          zipCode: ZIP_CODE,
          street: STREET,
          number,
          neighborhood: f.neighborhood,
          city: 'Curitiba',
          state: 'PR',
        }),
        timezone: TIMEZONE,
        contacts: { create: [{ position: 1, phone: `4130000${String(100 + index)}`, type: 'LANDLINE' }] },
        businessHours: { create: HOURS },
      },
    })

    const services: { id: string; priceCents: number }[] = []
    for (const s of SERVICES[f.type]) {
      services.push(
        await prisma.service.create({
          data: { ...s, priceCents: roundPrice(s.priceCents * f.price), establishmentId: establishment.id },
        }),
      )
    }
    const professionals: { id: string }[] = []
    for (const name of f.professionals) {
      professionals.push(
        await prisma.professional.create({
          data: { establishmentId: establishment.id, name, services: { connect: services.map((s) => ({ id: s.id })) } },
        }),
      )
    }

    // ─── Past services, each with its review ───
    // One per hour, from the day before yesterday back: the professional is never in two places at once
    const grades = f.ratings.flatMap((count, i) => Array<number>(count).fill(5 - i))
    const appointments = grades.map((rating, i) => {
      const day = addDays(today, -2 - Math.floor(i / 8))
      const startsAt = zonedToUtc(day, minutesToTime(9 * 60 + (i % 8) * 60), TIMEZONE)
      const service = services[i % services.length]!
      return {
        rating,
        service,
        id: randomUUID(),
        clientId: clientIds[reviewer++ % clientIds.length]!,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 45 * 60_000),
      }
    })
    await prisma.appointment.createMany({
      data: appointments.map((a) => ({
        id: a.id,
        establishmentId: establishment.id,
        clientId: a.clientId,
        professionalId: professionals[0]!.id,
        startsAt: a.startsAt,
        endsAt: a.endsAt,
        status: 'COMPLETED' as const,
        createdAt: new Date(a.startsAt.getTime() - 3 * 86_400_000),
      })),
    })
    await prisma.appointmentService.createMany({
      data: appointments.map((a) => ({
        appointmentId: a.id,
        serviceId: a.service.id,
        position: 1,
        priceCents: a.service.priceCents,
      })),
    })
    await prisma.review.createMany({
      data: appointments.map((a, i) => {
        const comments = COMMENTS[a.rating]!
        return {
          appointmentId: a.id,
          establishmentId: establishment.id,
          clientId: a.clientId,
          rating: a.rating,
          // About half write something
          comment: i % 2 === 0 ? comments[i % comments.length]! : null,
          createdAt: new Date(a.endsAt.getTime() + 86_400_000),
        }
      }),
    })

    created++
    reviewCount += appointments.length
  }

  return { created, skipped: takenSlugs.size, reviews: reviewCount }
}
