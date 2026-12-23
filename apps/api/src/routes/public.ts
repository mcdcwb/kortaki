import { Router } from 'express'
import { z } from 'zod'
import { establishmentManifest } from '../lib/app-manifest.js'
import { chosenServices, serviceChoiceFields, serviceListOrder } from '../lib/appointment-services.js'
import { payoutAccountOf } from '../lib/connect.js'
import { paymentsEnabled } from '../lib/stripe.js'
import { PAGE_SIZE, pageQuery, publicReviewSelect, ratingSummary, toPublicReview } from '../lib/reviews.js'
import { bookingWindow, getAvailability } from '../lib/booking.js'
import { readWeek } from '../lib/business-hours.js'
import { establishmentAddressSelect, withStreetLine } from '../lib/address.js'
import { HttpError } from '../lib/http-error.js'
import { prisma } from '../lib/prisma.js'
import { isValidDate } from '../lib/timezone.js'
import { isDemoEstablishment, isFictional } from '../demo/demo-scope.js'
import { verifyToken } from '../lib/jwt.js'
import {
  effectiveOptions,
  pinsBody,
  resolveLocation,
  searchBody,
  searchEstablishments,
  searchPins,
  SEARCH_PAGE_SIZE,
} from '../lib/search.js'

/** Routes anyone can open, without logging in: the establishment's page. */
export const publicRouter = Router()

async function findBySlug(slug: string) {
  const establishment = await prisma.establishment.findUnique({
    where: { slug: slug.toLowerCase() },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      logoUrl: true,
      coverUrl: true,
      ...establishmentAddressSelect,
      instagram: true,
      facebook: true,
      tiktok: true,
      website: true,
      contacts: { select: { phone: true, type: true, whatsapp: true }, orderBy: { position: 'asc' } },
      timezone: true,
      isDemo: true,
      owner: { select: { email: true } },
      stripeAccountId: true,
      stripeAccountStatus: true,
    },
  })
  if (!establishment) throw new HttpError(404, 'Estabelecimento não encontrado')
  // The owner's email and the Stripe account never leave here
  const { owner, isDemo, stripeAccountId, stripeAccountStatus, ...rest } = establishment
  // fictional: a search example, nobody books there (the page points to the demo barbershop)
  const fictional = isFictional({ slug: rest.slug, isDemo })
  // demo: phones and address are made up (the buttons on the page don't open anything)
  const demo = fictional || isDemoEstablishment({ slug: rest.slug, ownerEmail: owner.email })
  // Plans can be subscribed only with an active Stripe account to receive the money
  const canSubscribe =
    paymentsEnabled && Boolean(payoutAccountOf({ slug: rest.slug, isDemo, stripeAccountId, stripeAccountStatus, owner }))
  return { ...rest, demo, fictional, canSubscribe }
}

// ─── Search ────────────────────────────────────────────────
// POST (not GET): the client's position goes in the body, never in the URL (URLs end up in logs).
// Login is optional: a logged-in client without the phone's position is measured from the
// CEP of their Profile address.

/** The logged-in client, if there is one (an invalid token just means "not logged in"). */
function optionalClientId(authorization: string | undefined): string | null {
  const token = authorization?.startsWith('Bearer ') ? authorization.slice('Bearer '.length) : null
  const user = token ? verifyToken(token) : null
  return user?.role === 'CLIENT' ? user.id : null
}

/** The list: 20 per page. The answer has the position used, for the next pages. */
publicRouter.post('/search', async (req, res) => {
  const filters = searchBody.parse(req.body ?? {})
  const { location, placeStatus } = await resolveLocation(filters, optionalClientId(req.headers.authorization))
  const { sort, maxKm } = effectiveOptions(filters, location)
  const result = await searchEstablishments(filters, location)
  res.json({ ...result, page: filters.page, pageSize: SEARCH_PAGE_SIZE, location, placeStatus, sort, maxKm })
})

/** The same search for the Map: only the pins (up to 300). */
publicRouter.post('/search/pins', async (req, res) => {
  const filters = pinsBody.parse(req.body ?? {})
  const { location, placeStatus } = await resolveLocation(filters, optionalClientId(req.headers.authorization))
  const { sort, maxKm } = effectiveOptions(filters, location)
  const result = await searchPins(filters, location)
  res.json({ ...result, location, placeStatus, sort, maxKm })
})

/** How many reviews the page shows; the others are in "Ver todas". */
const LATEST_REVIEWS = 3

publicRouter.get('/establishments/:slug', async (req, res) => {
  const { id, timezone, canSubscribe, ...establishment } = await findBySlug(req.params.slug)

  const [businessHours, services, professionals, rating, latestReviews, plans] = await Promise.all([
    readWeek(id),
    // Only services that someone active can do (the others can't be booked)
    prisma.service.findMany({
      where: { establishmentId: id, active: true, professionals: { some: { active: true } } },
      select: {
        id: true,
        name: true,
        description: true,
        priceCents: true,
        durationMinutes: true,
        cleanupMinutes: true,
        professionals: { where: { active: true }, select: { id: true } },
      },
      // The order also decides which service is "the last" in a booking of several
      orderBy: serviceListOrder,
    }),
    prisma.professional.findMany({
      where: { establishmentId: id, active: true, services: { some: { active: true } } },
      select: { id: true, name: true, avatarUrl: true },
      orderBy: { name: 'asc' },
    }),
    ratingSummary(id),
    prisma.review.findMany({
      where: { establishmentId: id },
      select: publicReviewSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: LATEST_REVIEWS,
    }),
    prisma.plan.findMany({
      where: { establishmentId: id, active: true },
      select: {
        id: true,
        name: true,
        description: true,
        priceCents: true,
        items: {
          select: { serviceId: true, quantityPerMonth: true, maxPerWeek: true, service: { select: { name: true } } },
          orderBy: { service: { name: 'asc' } },
        },
      },
      orderBy: { priceCents: 'asc' },
    }),
  ])

  const { today, lastDay } = bookingWindow(timezone, new Date())

  res.json({
    establishment: withStreetLine(establishment),
    businessHours,
    services: services.map(({ professionals, ...service }) => ({
      ...service,
      professionalIds: professionals.map((p) => p.id),
    })),
    professionals,
    rating,
    latestReviews: latestReviews.map(toPublicReview),
    plans: plans.map(({ items, ...plan }) => ({
      ...plan,
      items: items.map(({ service, ...item }) => ({ ...item, serviceName: service.name })),
      /** false: no "Assinar" ("Assinatura indisponível no momento") */
      canSubscribe,
    })),
    /** Same as each plan's canSubscribe (apps installed before it read this one) */
    paymentsEnabled: canSubscribe,
    // The days the client can choose, in the establishment's time zone
    bookingWindow: { firstDay: today.date, lastDay },
  })
})

/** Every review of the business, most recent first, 20 per page. */
publicRouter.get('/establishments/:slug/reviews', async (req, res) => {
  const { page } = pageQuery.parse(req.query)
  const { id, name, slug } = await findBySlug(req.params.slug)

  const [rating, reviews] = await Promise.all([
    ratingSummary(id),
    prisma.review.findMany({
      where: { establishmentId: id },
      select: publicReviewSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ])

  res.json({
    establishment: { name, slug },
    rating,
    reviews: reviews.map(toPublicReview),
    hasMore: page * PAGE_SIZE < rating.count,
  })
})

/** Installable app with the business's name and logo (see lib/app-manifest.ts). */
publicRouter.get('/establishments/:slug/manifest', async (req, res) => {
  const establishment = await findBySlug(req.params.slug)
  res
    .type('application/manifest+json')
    // Short cache: a new logo or name reaches the phone soon
    .set('Cache-Control', 'public, max-age=300')
    .send(JSON.stringify(establishmentManifest(establishment)))
})

const availabilityQuery = z
  .object({
    professionalId: z.string().min(1).optional(),
    date: z.string({ error: 'Escolha o dia' }).refine(isValidDate, 'Dia inválido'),
  })
  .extend(serviceChoiceFields)
  .transform(chosenServices)

/**
 * Free times on a day for one or more services together (serviceIds=a,b).
 * Without professionalId = "qualquer um".
 */
publicRouter.get('/establishments/:slug/availability', async (req, res) => {
  const query = availabilityQuery.parse(req.query)
  const establishment = await findBySlug(req.params.slug)

  const { slots } = await getAvailability({
    establishment,
    serviceIds: query.serviceIds,
    professionalId: query.professionalId ?? null,
    date: query.date,
    now: new Date(),
  })

  res.json({ date: query.date, times: slots.map((slot) => slot.time) })
})
