import { Router } from 'express'
import { z } from 'zod'
import {
  ADDRESS_FIELDS,
  checkEstablishmentAddress,
  establishmentAddressSelect,
  establishmentAddressShape,
} from '../../lib/address.js'
import { optionalTaxIdField } from '../../lib/documents.js'
import { locationFor } from '../../lib/establishment-location.js'
import { HttpError } from '../../lib/http-error.js'
import { isUniqueViolation, prisma } from '../../lib/prisma.js'
import {
  isReservedSlug,
  SLUG_MAX_LENGTH,
  SLUG_MIN_LENGTH,
  SLUG_PATTERN,
} from '../../lib/slug.js'
import { deleteImage, saveImage } from '../../lib/storage.js'
import { uploadImage } from '../../lib/upload.js'
import { normalizeFacebook, normalizeInstagram, normalizeTiktok, normalizeWebsite } from '../../lib/social.js'
import { contactsField, ESTABLISHMENT_TYPES, optionalSocial, optionalText } from '../../lib/validation.js'
import { getEstablishmentId } from '../../middlewares/owner.js'

export const establishmentRouter = Router()

const establishmentSelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  logoUrl: true,
  coverUrl: true,
  zipCode: true,
  street: true,
  number: true,
  complement: true,
  neighborhood: true,
  city: true,
  state: true,
  instagram: true,
  facebook: true,
  tiktok: true,
  website: true,
  type: true,
  latitude: true,
  longitude: true,
  taxId: true, // only here, for the owner: never on the public page
  contacts: { select: { phone: true, type: true, whatsapp: true }, orderBy: { position: 'asc' } },
} as const

const updateSchema = z.object({
  name: z
    .string({ error: 'Informe o nome do negócio' })
    .trim()
    .min(2, 'Informe o nome do negócio')
    .max(100, 'Nome muito longo')
    .optional(),
  slug: z
    .string({ error: 'Informe o link' })
    .trim()
    .toLowerCase()
    .min(SLUG_MIN_LENGTH, `O link precisa ter pelo menos ${SLUG_MIN_LENGTH} caracteres`)
    .max(SLUG_MAX_LENGTH, `O link pode ter no máximo ${SLUG_MAX_LENGTH} caracteres`)
    .regex(SLUG_PATTERN, 'Use só letras minúsculas, números e hífen (ex.: barbearia-do-ze)')
    .refine((slug) => !isReservedSlug(slug), 'Este link não está disponível')
    .optional(),
  description: optionalText(500, 'A descrição pode ter no máximo 500 caracteres'),
  contacts: contactsField,
  instagram: optionalSocial(normalizeInstagram, 'Instagram inválido. Informe o usuário, ex.: @barbeariadoze'),
  facebook: optionalSocial(normalizeFacebook, 'Facebook inválido. Informe o usuário ou o link da página'),
  tiktok: optionalSocial(normalizeTiktok, 'TikTok inválido. Informe o usuário, ex.: @barbeariadoze'),
  website: optionalSocial(normalizeWebsite, 'Site inválido, ex.: barbeariadoze.com.br'),
  /** CPF or CNPJ (optional) */
  taxId: optionalTaxIdField,
  type: z.enum(ESTABLISHMENT_TYPES, { error: 'Escolha o tipo do negócio' }).optional(),
  /** Pin moved by the owner on the map (both or neither) */
  latitude: z.number({ error: 'Posição inválida' }).min(-90).max(90).optional(),
  longitude: z.number({ error: 'Posição inválida' }).min(-180).max(180).optional(),
})

const SLUG_TAKEN = new HttpError(409, 'Este link já está em uso', { slug: 'Este link já está em uso' })

// ─── Read and edit ───────────────────────────────────────

establishmentRouter.get('/', async (req, res) => {
  const id = getEstablishmentId(req)

  const [establishment, services, professionals, businessHours] = await Promise.all([
    prisma.establishment.findUniqueOrThrow({ where: { id }, select: establishmentSelect }),
    prisma.service.count({ where: { establishmentId: id, active: true, deletedAt: null } }),
    prisma.professional.count({ where: { establishmentId: id, active: true, deletedAt: null } }),
    prisma.businessHour.count({ where: { establishmentId: id } }),
  ])

  // "setup" feeds the "first steps" list on the dashboard
  res.json({ establishment, setup: { services, professionals, businessHours } })
})

establishmentRouter.patch('/', async (req, res) => {
  const id = getEstablishmentId(req)
  // The address goes together: once any of its fields is sent, CEP, street, number,
  // neighborhood, city and state are required (not sent at all = keep the current one)
  const body = (req.body ?? {}) as Record<string, unknown>
  const withAddress = ADDRESS_FIELDS.some((field) => field in body)
  const schema = withAddress
    ? updateSchema.extend(establishmentAddressShape).superRefine(checkEstablishmentAddress)
    : updateSchema
  const { contacts, latitude, longitude, ...parsed } = schema.parse(body)
  if ((latitude === undefined) !== (longitude === undefined)) {
    throw new HttpError(400, 'Posição inválida', { latitude: 'Envie a latitude e a longitude juntas' })
  }
  const pin = latitude !== undefined && longitude !== undefined ? { latitude, longitude } : undefined
  const fields = 'complement' in parsed ? { ...parsed, complement: parsed.complement || null } : parsed

  if (fields.slug) {
    const taken = await prisma.establishment.findFirst({
      where: { slug: fields.slug, NOT: { id } },
      select: { id: true },
    })
    if (taken) throw SLUG_TAKEN
  }

  // Position on the map: looked up only when the address changed (or set by the pin)
  let location: Awaited<ReturnType<typeof locationFor>> = { data: null, geocoding: null }
  if (withAddress || pin) {
    const current = await prisma.establishment.findUniqueOrThrow({
      where: { id },
      select: { ...establishmentAddressSelect, geocodedAddress: true },
    })
    location = await locationFor({ ...current, ...fields }, current.geocodedAddress, pin)
  }
  const data = { ...fields, ...location.data }

  try {
    const establishment = await prisma.$transaction(async (tx) => {
      // Contacts sent: they replace the current ones, in the order received
      if (contacts) {
        await tx.establishmentContact.deleteMany({ where: { establishmentId: id } })
        await tx.establishmentContact.createMany({
          data: contacts.map((contact, i) => ({ ...contact, establishmentId: id, position: i + 1 })),
        })
      }
      return tx.establishment.update({ where: { id }, data, select: establishmentSelect })
    })
    // geocoding: "not_found" or "error" = the screen asks the owner to mark the place on the map
    res.json({ establishment, geocoding: location.geocoding })
  } catch (error) {
    if (isUniqueViolation(error)) throw SLUG_TAKEN
    throw error
  }
})

// ─── Logo and cover photo ────────────────────────────────

const imageFields = { logo: 'logoUrl', cover: 'coverUrl' } as const

for (const [route, field] of Object.entries(imageFields)) {
  // Send the file as multipart/form-data, in a field named "image"
  establishmentRouter.post(`/${route}`, uploadImage, async (req, res) => {
    const id = getEstablishmentId(req)
    if (!req.file) throw new HttpError(400, 'Envie uma imagem')

    const url = await saveImage(req.file.buffer)
    const current = await prisma.establishment.findUniqueOrThrow({
      where: { id },
      select: { logoUrl: true, coverUrl: true },
    })
    const establishment = await prisma.establishment.update({
      where: { id },
      data: { [field]: url },
      select: establishmentSelect,
    })
    await deleteImage(current[field])

    res.json({ establishment })
  })

  establishmentRouter.delete(`/${route}`, async (req, res) => {
    const id = getEstablishmentId(req)

    const current = await prisma.establishment.findUniqueOrThrow({
      where: { id },
      select: { logoUrl: true, coverUrl: true },
    })
    const establishment = await prisma.establishment.update({
      where: { id },
      data: { [field]: null },
      select: establishmentSelect,
    })
    await deleteImage(current[field])

    res.json({ establishment })
  })
}
