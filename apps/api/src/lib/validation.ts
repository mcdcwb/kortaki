import { z } from 'zod'

/**
 * Optional text field. Empty text becomes null (clears the value in the database).
 * Not sent at all = keep the current value.
 */
export function optionalText(max: number, tooLongMessage = 'Texto muito longo') {
  return z
    .string({ error: 'Valor inválido' })
    .trim()
    .max(max, tooLongMessage)
    .nullish()
    .transform((value) => (value ? value : value === undefined ? undefined : null))
}

/** Optional phone: keeps only digits; empty becomes null. */
export const optionalPhone = z
  .string({ error: 'Telefone inválido' })
  .nullish()
  .transform((value) => (value == null ? value : value.replace(/\D/g, '') || null))
  .refine((value) => value == null || /^\d{10,11}$/.test(value), 'Telefone inválido. Informe DDD + número')

/** "09:00", "18:30"... */
export const timeField = z
  .string({ error: 'Informe o horário' })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido')

/**
 * Optional social network / website: empty becomes null, not sent = keep.
 * "normalize" returns the value to save, or null when it's invalid.
 */
export function optionalSocial(normalize: (value: string) => string | null, invalidMessage: string) {
  return z
    .string({ error: invalidMessage })
    .trim()
    .max(300, invalidMessage)
    .nullish()
    .transform((value, ctx) => {
      if (value === undefined) return undefined
      if (!value) return null
      const normalized = normalize(value)
      if (normalized === null) {
        ctx.addIssue({ code: 'custom', message: invalidMessage })
        return z.NEVER
      }
      return normalized
    })
}

/** A business phone number: "Fixo" (DDD + 8 digits) or "Celular" (DDD + 9 + 8 digits). */
export const contactField = z
  .object({
    phone: z.string({ error: 'Informe o número' }).transform((value) => value.replace(/\D/g, '')),
    type: z.enum(['LANDLINE', 'MOBILE'], { error: 'Escolha fixo ou celular' }),
    whatsapp: z.boolean({ error: 'Valor inválido' }).optional().default(false),
  })
  .superRefine((contact, ctx) => {
    if (!contact.phone) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Informe o número' })
    } else if (contact.type === 'LANDLINE' && !/^[1-9]{2}[2-5]\d{7}$/.test(contact.phone)) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Telefone fixo inválido. Informe DDD + 8 números' })
    } else if (contact.type === 'MOBILE' && !/^[1-9]{2}9\d{8}$/.test(contact.phone)) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Celular inválido. Informe DDD + 9 números' })
    }
  })

export const MAX_CONTACTS = 2

/** Up to 2 numbers, without repeating. Not sent = keep the current ones; [] = remove all. */
export const contactsField = z
  .array(contactField, { error: 'Contatos inválidos' })
  .max(MAX_CONTACTS, `Informe no máximo ${MAX_CONTACTS} números`)
  .superRefine((contacts, ctx) => {
    if (contacts.length === 2 && contacts[0].phone && contacts[0].phone === contacts[1].phone) {
      ctx.addIssue({ code: 'custom', path: [1, 'phone'], message: 'Este número já foi informado' })
    }
  })
  .optional()

/** Barbearia, Salão de beleza, Manicure/Pedicure (same values as the database). */
export const ESTABLISHMENT_TYPES = ['BARBERSHOP', 'HAIRDRESSER', 'BEAUTY_SALON', 'NAIL_SALON'] as const
