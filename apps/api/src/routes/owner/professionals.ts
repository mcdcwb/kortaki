import { Router } from 'express'
import { z } from 'zod'
import { HttpError } from '../../lib/http-error.js'
import { isForeignKeyViolation, prisma } from '../../lib/prisma.js'
import { deleteImage, saveImage } from '../../lib/storage.js'
import { uploadImage } from '../../lib/upload.js'
import { optionalPhone } from '../../lib/validation.js'
import { getEstablishmentId } from '../../middlewares/owner.js'

export const professionalsRouter = Router()

const professionalSelect = {
  id: true,
  name: true,
  phone: true,
  avatarUrl: true,
  active: true,
  services: {
    where: { deletedAt: null },
    select: { id: true, name: true, active: true },
    orderBy: { name: 'asc' },
  },
} as const

const nameField = z
  .string({ error: 'Informe o nome' })
  .trim()
  .min(2, 'Informe o nome')
  .max(80, 'Nome muito longo')

const serviceIdsField = z
  .array(z.string({ error: 'Serviço inválido' }), { error: 'Escolha os serviços' })
  .max(200)
  .transform((ids) => [...new Set(ids)]) // ignore repeated ids

const createSchema = z.object({
  name: nameField,
  phone: optionalPhone,
  serviceIds: serviceIdsField.default([]),
})

// On edit, a field that is not sent keeps its current value
// (no default here, or a missing serviceIds would remove all services)
const updateSchema = z.object({
  name: nameField.optional(),
  phone: optionalPhone,
  serviceIds: serviceIdsField.optional(),
  active: z.boolean({ error: 'Valor inválido' }).optional(),
})

/** Services must belong to the same establishment as the professional. */
async function ensureOwnedServices(serviceIds: string[], establishmentId: string) {
  if (serviceIds.length === 0) return

  const count = await prisma.service.count({
    where: { id: { in: serviceIds }, establishmentId, deletedAt: null },
  })
  if (count !== serviceIds.length) {
    throw new HttpError(400, 'Confira os dados informados', {
      serviceIds: 'Um dos serviços escolhidos não existe',
    })
  }
}

/** 404 if the professional is from another establishment (or deleted); returns the current photo. */
async function ensureOwnedProfessional(id: string, establishmentId: string) {
  const professional = await prisma.professional.findFirst({
    where: { id, establishmentId, deletedAt: null },
    select: { avatarUrl: true },
  })
  if (!professional) throw new HttpError(404, 'Profissional não encontrado')
  return professional
}

professionalsRouter.get('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)

  const professionals = await prisma.professional.findMany({
    where: { establishmentId, deletedAt: null },
    select: professionalSelect,
    orderBy: [{ active: 'desc' }, { name: 'asc' }],
  })

  res.json({ professionals })
})

professionalsRouter.get('/:id', async (req, res) => {
  const establishmentId = getEstablishmentId(req)

  const professional = await prisma.professional.findFirst({
    where: { id: req.params.id, establishmentId, deletedAt: null },
    select: professionalSelect,
  })
  if (!professional) throw new HttpError(404, 'Profissional não encontrado')

  res.json({ professional })
})

professionalsRouter.post('/', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { serviceIds, ...data } = createSchema.parse(req.body)
  await ensureOwnedServices(serviceIds, establishmentId)

  const professional = await prisma.professional.create({
    data: {
      ...data,
      establishmentId,
      services: { connect: serviceIds.map((id) => ({ id })) },
    },
    select: professionalSelect,
  })

  res.status(201).json({ professional })
})

professionalsRouter.patch('/:id', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { serviceIds, ...data } = updateSchema.parse(req.body)
  await ensureOwnedProfessional(req.params.id, establishmentId)
  if (serviceIds) await ensureOwnedServices(serviceIds, establishmentId)

  const professional = await prisma.professional.update({
    where: { id: req.params.id },
    data: {
      ...data,
      // "set" replaces the whole list with the services that were checked
      ...(serviceIds && { services: { set: serviceIds.map((id) => ({ id })) } }),
    },
    select: professionalSelect,
  })

  res.json({ professional })
})

/**
 * Delete. Never booked: really deleted (with the photo). Already booked: marked
 * as deleted (and deactivated), so they leave every list but the old bookings
 * keep their name. Refused while they still have bookings ahead.
 */
professionalsRouter.delete('/:id', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { avatarUrl } = await ensureOwnedProfessional(req.params.id, establishmentId)
  const id = req.params.id

  const ahead = await prisma.appointment.count({
    where: { professionalId: id, status: { not: 'CANCELLED' }, endsAt: { gt: new Date() } },
  })
  if (ahead > 0) {
    throw new HttpError(409, 'Este profissional tem agendamentos marcados. Cancele-os antes de excluir.')
  }

  const markDeleted = () =>
    prisma.professional.update({ where: { id }, data: { active: false, deletedAt: new Date() } })

  if (await prisma.appointment.count({ where: { professionalId: id } })) {
    await markDeleted()
    return res.status(204).end()
  }
  try {
    await prisma.professional.delete({ where: { id } })
  } catch (error) {
    // Booked a moment ago: keep them for the history
    if (!isForeignKeyViolation(error)) throw error
    await markDeleted()
    return res.status(204).end()
  }
  await deleteImage(avatarUrl) // only once the professional is really gone

  res.status(204).end()
})

// ─── Profile photo ───────────────────────────────────────

// Send the file as multipart/form-data, in a field named "image"
professionalsRouter.post('/:id/avatar', uploadImage, async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const { id } = req.params as { id: string } // multer in front hides the type of :id
  const current = await ensureOwnedProfessional(id, establishmentId)
  if (!req.file) throw new HttpError(400, 'Envie uma imagem')

  const avatarUrl = await saveImage(req.file.buffer)
  const professional = await prisma.professional.update({
    where: { id },
    data: { avatarUrl },
    select: professionalSelect,
  })
  await deleteImage(current.avatarUrl)

  res.json({ professional })
})

professionalsRouter.delete('/:id/avatar', async (req, res) => {
  const establishmentId = getEstablishmentId(req)
  const current = await ensureOwnedProfessional(req.params.id, establishmentId)

  const professional = await prisma.professional.update({
    where: { id: req.params.id },
    data: { avatarUrl: null },
    select: professionalSelect,
  })
  await deleteImage(current.avatarUrl)

  res.json({ professional })
})
