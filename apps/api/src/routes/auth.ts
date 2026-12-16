import { Router } from 'express'
import { z } from 'zod'
import { DEMO_DOMAIN } from '../demo/demo-accounts.js'
import type { User } from '../generated/prisma/client.js'
import { addressColumns, addressOf, addressSchema } from '../lib/address.js'
import { CPF_LOCKED, CPF_TAKEN, cpfField, maskCpf, optionalTaxIdField } from '../lib/documents.js'
import { HttpError } from '../lib/http-error.js'
import { signToken } from '../lib/jwt.js'
import { hashPassword, verifyAgainstDummy, verifyPassword } from '../lib/password.js'
import { isUniqueViolation, prisma } from '../lib/prisma.js'
import { generateUniqueSlug } from '../lib/slug.js'
import { deleteImage, saveImage } from '../lib/storage.js'
import { uploadImage } from '../lib/upload.js'
import { ESTABLISHMENT_TYPES } from '../lib/validation.js'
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

const accountSchema = z.object({
  name: nameField,
  email: emailField,
  phone: phoneField,
  password: passwordField,
})

const registerClientSchema = accountSchema.extend({
  cpf: cpfField,
})

const registerBusinessSchema = accountSchema.extend({
  businessName: z
    .string({ error: 'Informe o nome do seu negócio' })
    .trim()
    .min(2, 'Informe o nome do seu negócio')
    .max(100, 'Nome muito longo'),
  /** Barbearia, Salão de beleza or Manicure/Pedicure (required for every new business) */
  businessType: z.enum(ESTABLISHMENT_TYPES, { error: 'Escolha o tipo do negócio' }),
  /** The business's CPF or CNPJ (optional) */
  taxId: optionalTaxIdField,
})

const loginSchema = z.object({
  email: z.string({ error: 'Informe seu email' }).trim().toLowerCase().min(1, 'Informe seu email'),
  password: z.string({ error: 'Informe sua senha' }).min(1, 'Informe sua senha'),
})

// ─── Helpers ─────────────────────────────────────────────

const EMAIL_TAKEN = 'Este email já está cadastrado'

/**
 * User data that is safe to send to the front: no password hash, and the CPF
 * only partly hidden ("***.456.789-**"), never whole.
 */
function toPublicUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    cpfMasked: maskCpf(user.cpf),
    /** Only for the user themself (this is never sent to anyone else) */
    address: addressOf(user),
    avatarUrl: user.avatarUrl,
    role: user.role,
  }
}

export function authResponse(user: User) {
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
  if (existing) throw new HttpError(409, EMAIL_TAKEN, { email: EMAIL_TAKEN })
}

async function ensureCpfIsFree(cpf: string) {
  const existing = await prisma.user.findUnique({ where: { cpf }, select: { id: true } })
  if (existing) throw new HttpError(409, CPF_TAKEN, { cpf: CPF_TAKEN })
}

/** Demo accounts keep the same email and password, so the demo never breaks. */
function ensureNotDemo(email: string) {
  if (email.endsWith(DEMO_DOMAIN)) {
    throw new HttpError(403, 'Na conta de demonstração não é possível trocar email nem senha')
  }
}

/** Asks for the current password before changing the email or the password. */
async function checkCurrentPassword(passwordHash: string, currentPassword: string) {
  if (!(await verifyPassword(currentPassword, passwordHash))) {
    throw new HttpError(400, 'Senha atual incorreta', { currentPassword: 'Senha atual incorreta' })
  }
}

/** Only real accounts (with email and password): a client without login never gets here. */
async function findMe(id: string) {
  const user = await prisma.user.findUnique({ where: { id } })
  if (!user || !user.email || !user.passwordHash) throw new HttpError(401, 'Faça login para continuar')
  return user as User & { email: string; passwordHash: string }
}

// ─── Routes ──────────────────────────────────────────────

authRouter.post('/register/client', async (req, res) => {
  const data = registerClientSchema.parse(req.body)
  await ensureEmailIsFree(data.email)
  await ensureCpfIsFree(data.cpf)

  try {
    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        phone: data.phone,
        cpf: data.cpf,
        passwordHash: await hashPassword(data.password),
        role: 'CLIENT',
      },
    })
    res.status(201).json(authResponse(user))
  } catch (error) {
    // Someone registered the same email (or CPF) at the same moment
    if (!isUniqueViolation(error)) throw error
    await ensureEmailIsFree(data.email)
    await ensureCpfIsFree(data.cpf)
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
            create: { name: data.businessName, slug, type: data.businessType, taxId: data.taxId ?? null },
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
  // A client without login (created by a business) never logs in: no password to check
  const valid = user?.passwordHash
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
  phone: phoneField.optional(),
})

/**
 * Edits the logged-in user's phone. Name and CPF are locked (only the support
 * changes them); email and password have their own routes, which ask for the
 * current password.
 */
authRouter.patch('/me', requireAuth, async (req, res) => {
  const { id } = getAuthUser(req)
  const body = (req.body ?? {}) as Record<string, unknown>
  if ('name' in body || 'cpf' in body) {
    throw new HttpError(403, CPF_LOCKED)
  }
  if ('email' in body || 'password' in body) {
    throw new HttpError(400, 'Use a troca de email ou de senha do perfil')
  }
  const data = updateProfileSchema.parse(body)

  await findMe(id)
  const user = await prisma.user.update({ where: { id }, data })
  res.json({ user: toPublicUser(user) })
})

/** Accounts created before the CPF existed: the client informs it once; after that it's locked. */
authRouter.post('/me/cpf', requireAuth, async (req, res) => {
  const { id } = getAuthUser(req)
  const { cpf } = z.object({ cpf: cpfField }).parse(req.body)

  const me = await findMe(id)
  if (me.role !== 'CLIENT') throw new HttpError(403, 'Só contas de cliente informam o CPF aqui')
  if (me.cpf) throw new HttpError(409, `O CPF já foi informado. ${CPF_LOCKED}`)
  await ensureCpfIsFree(cpf)

  // "cpf: null" in the filter: two taps at the same time don't overwrite each other
  try {
    const { count } = await prisma.user.updateMany({ where: { id, cpf: null }, data: { cpf } })
    if (count === 0) throw new HttpError(409, `O CPF já foi informado. ${CPF_LOCKED}`)
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, CPF_TAKEN, { cpf: CPF_TAKEN })
    throw error
  }

  res.json({ user: toPublicUser(await findMe(id)) })
})

// ─── Address (client's Perfil) ───────────────────────────

/** Saves the whole address; everything empty removes it. */
authRouter.put('/me/address', requireAuth, async (req, res) => {
  const { id } = getAuthUser(req)
  const me = await findMe(id)
  if (me.role !== 'CLIENT') throw new HttpError(403, 'Só contas de cliente têm endereço')
  const address = addressSchema.parse(req.body ?? {})

  const user = await prisma.user.update({ where: { id }, data: addressColumns(address) })
  res.json({ user: toPublicUser(user) })
})

authRouter.delete('/me/address', requireAuth, async (req, res) => {
  const { id } = getAuthUser(req)
  await findMe(id)
  const user = await prisma.user.update({ where: { id }, data: addressColumns(null) })
  res.json({ user: toPublicUser(user) })
})

const changeEmailSchema = z.object({
  email: emailField,
  currentPassword: z.string({ error: 'Informe sua senha atual' }).min(1, 'Informe sua senha atual'),
})

authRouter.patch('/me/email', requireAuth, async (req, res) => {
  const { id } = getAuthUser(req)
  const me = await findMe(id)
  ensureNotDemo(me.email)
  const data = changeEmailSchema.parse(req.body)

  await checkCurrentPassword(me.passwordHash, data.currentPassword)
  if (data.email === me.email) {
    throw new HttpError(400, 'Confira os dados informados', { email: 'Este já é o seu email' })
  }
  await ensureEmailIsFree(data.email)

  try {
    const user = await prisma.user.update({ where: { id }, data: { email: data.email } })
    res.json({ user: toPublicUser(user) })
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, EMAIL_TAKEN, { email: EMAIL_TAKEN })
    throw error
  }
})

const changePasswordSchema = z
  .object({
    currentPassword: z.string({ error: 'Informe sua senha atual' }).min(1, 'Informe sua senha atual'),
    newPassword: passwordField,
    newPasswordConfirmation: z.string({ error: 'Repita a nova senha' }),
  })
  .refine((data) => data.newPassword === data.newPasswordConfirmation, {
    path: ['newPasswordConfirmation'],
    message: 'As senhas não são iguais',
  })

authRouter.patch('/me/password', requireAuth, async (req, res) => {
  const { id } = getAuthUser(req)
  const me = await findMe(id)
  ensureNotDemo(me.email)
  const data = changePasswordSchema.parse(req.body)

  await checkCurrentPassword(me.passwordHash, data.currentPassword)
  await prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(data.newPassword) } })
  res.status(204).end()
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
