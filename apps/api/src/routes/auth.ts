import { Router } from 'express'
import { z } from 'zod'
import { DEMO_DOMAIN } from '../demo/demo-accounts.js'
import type { User } from '../generated/prisma/client.js'
import { HttpError } from '../lib/http-error.js'
import { signToken } from '../lib/jwt.js'
import { hashPassword, verifyAgainstDummy, verifyPassword } from '../lib/password.js'
import { isUniqueViolation, prisma } from '../lib/prisma.js'
import { generateUniqueSlug } from '../lib/slug.js'
import { deleteImage, saveImage } from '../lib/storage.js'
import { uploadImage } from '../lib/upload.js'
import { getAuthUser, requireAuth } from '../middlewares/auth.js'

export const authRouter = Router()

// ─── Validation ──────────────────────────────────────────

const nameField = z
  .string({ error: 'Informe seu nome' })
  .trim()
  .min(2, 'Informe seu nome')
  .max(100, 'Nome muito longo')

const emailField = z
  .string({ error: 'Informe seu email' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Email inválido' }))

const phoneField = z
  .string({ error: 'Informe seu celular' })
  .transform((value) => value.replace(/\D/g, '')) // keep only digits
  .pipe(z.string().regex(/^\d{10,11}$/, 'Celular inválido. Informe DDD + número'))

const passwordField = z
  .string({ error: 'Informe uma senha' })
  .min(8, 'A senha precisa ter pelo menos 8 caracteres')
  .max(72, 'A senha pode ter no máximo 72 caracteres')

const registerClientSchema = z.object({
  name: nameField,
  email: emailField,
  phone: phoneField,
  password: passwordField,
})

const registerBusinessSchema = registerClientSchema.extend({
  businessName: z
    .string({ error: 'Informe o nome do seu negócio' })
    .trim()
    .min(2, 'Informe o nome do seu negócio')
    .max(100, 'Nome muito longo'),
})

const loginSchema = z.object({
  email: z.string({ error: 'Informe seu email' }).trim().toLowerCase().min(1, 'Informe seu email'),
  password: z.string({ error: 'Informe sua senha' }).min(1, 'Informe sua senha'),
})

// ─── Helpers ─────────────────────────────────────────────

const EMAIL_TAKEN = 'Este email já está cadastrado'

/** User data that is safe to send to the front (no password hash). */
function toPublicUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    role: user.role,
  }
}

function authResponse(user: User) {
  return {
    token: signToken({ id: user.id, role: user.role }),
    user: toPublicUser(user),
  }
}

async function ensureEmailIsFree(email: string) {
  // Demo accounts are recreated by "npm run db:seed": a real account can't use that domain
  if (email.endsWith(DEMO_DOMAIN)) {
    throw new HttpError(400, 'Confira os dados informados', { email: 'Este email é reservado para a demonstração' })
  }
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (existing) throw new HttpError(409, EMAIL_TAKEN)
}

// ─── Routes ──────────────────────────────────────────────

authRouter.post('/register/client', async (req, res) => {
  const data = registerClientSchema.parse(req.body)
  await ensureEmailIsFree(data.email)

  try {
    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        phone: data.phone,
        passwordHash: await hashPassword(data.password),
        role: 'CLIENT',
      },
    })
    res.status(201).json(authResponse(user))
  } catch (error) {
    // Someone registered the same email at the same moment
    if (isUniqueViolation(error)) throw new HttpError(409, EMAIL_TAKEN)
    throw error
  }
})

authRouter.post('/register/business', async (req, res) => {
  const data = registerBusinessSchema.parse(req.body)
  await ensureEmailIsFree(data.email)

  const passwordHash = await hashPassword(data.password)

  // The slug can be taken between choosing it and saving it (two sign-ups at
  // the same time). In that case, pick the next one and try again.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const slug = await generateUniqueSlug(data.businessName)

    try {
      // User and establishment are created together: both or neither.
      const user = await prisma.user.create({
        data: {
          name: data.name,
          email: data.email,
          phone: data.phone,
          passwordHash,
          role: 'OWNER',
          establishment: {
            create: { name: data.businessName, slug },
          },
        },
      })
      res.status(201).json(authResponse(user))
      return
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      await ensureEmailIsFree(data.email) // was it the email? then 409
    }
  }

  throw new HttpError(500, 'Não foi possível criar o cadastro. Tente novamente.')
})

authRouter.post('/login', async (req, res) => {
  const { email, password } = loginSchema.parse(req.body)

  const user = await prisma.user.findUnique({ where: { email } })
  const valid = user
    ? await verifyPassword(password, user.passwordHash)
    : await verifyAgainstDummy(password)

  if (!user || !valid) {
    throw new HttpError(401, 'Email ou senha incorretos')
  }

  res.json(authResponse(user))
})

authRouter.get('/me', requireAuth, async (req, res) => {
  const { id } = getAuthUser(req)

  const user = await prisma.user.findUnique({ where: { id } })
  if (!user) throw new HttpError(401, 'Faça login para continuar')

  res.json({ user: toPublicUser(user) })
})

const updateProfileSchema = z.object({
  name: nameField.optional(),
  phone: phoneField.optional(),
})

/** Edits the logged-in user's name and phone. The email can't be changed here. */
authRouter.patch('/me', requireAuth, async (req, res) => {
  const { id } = getAuthUser(req)
  const data = updateProfileSchema.parse(req.body)

  const exists = await prisma.user.findUnique({ where: { id }, select: { id: true } })
  if (!exists) throw new HttpError(401, 'Faça login para continuar')

  const user = await prisma.user.update({ where: { id }, data })
  res.json({ user: toPublicUser(user) })
})

// ─── Profile photo ───────────────────────────────────────

/** Sends or replaces the profile photo (multipart/form-data, field "image"). */
authRouter.post('/me/avatar', requireAuth, uploadImage, async (req, res) => {
  const { id } = getAuthUser(req)
  if (!req.file) throw new HttpError(400, 'Envie uma imagem')

  const current = await prisma.user.findUnique({ where: { id }, select: { avatarUrl: true } })
  if (!current) throw new HttpError(401, 'Faça login para continuar')

  const avatarUrl = await saveImage(req.file.buffer)
  const user = await prisma.user.update({ where: { id }, data: { avatarUrl } })
  await deleteImage(current.avatarUrl)

  res.json({ user: toPublicUser(user) })
})

authRouter.delete('/me/avatar', requireAuth, async (req, res) => {
  const { id } = getAuthUser(req)

  const current = await prisma.user.findUnique({ where: { id }, select: { avatarUrl: true } })
  if (!current) throw new HttpError(401, 'Faça login para continuar')

  const user = await prisma.user.update({ where: { id }, data: { avatarUrl: null } })
  await deleteImage(current.avatarUrl)

  res.json({ user: toPublicUser(user) })
})
