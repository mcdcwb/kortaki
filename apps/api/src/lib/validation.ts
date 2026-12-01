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
