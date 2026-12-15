import { cnpj, cpf } from 'cpf-cnpj-validator'
import { z } from 'zod'

// CPF of the client accounts and CPF/CNPJ of the businesses.
// Saved without the mask; never sent whole to the front nor written to the logs.

export const CPF_INVALID = 'CPF inválido'
export const CPF_TAKEN = 'Este CPF já está cadastrado'
export const CPF_LOCKED = 'Para alterar nome ou CPF, fale com o suporte'
export const TAX_ID_INVALID = 'CPF ou CNPJ inválido'

/** Required CPF: accepts it with or without the mask, keeps only the digits. */
export const cpfField = z
  .string({ error: 'Informe seu CPF' })
  .trim()
  .min(1, 'Informe seu CPF')
  .transform((value) => value.replace(/\D/g, ''))
  .refine((digits) => digits.length === 11 && cpf.isValid(digits), CPF_INVALID)

/**
 * The CPF (11 digits) or CNPJ (14 characters; since July/2026 it can have
 * letters) without the mask, or null when it's neither.
 */
export function normalizeTaxId(value: string): string | null {
  const digits = value.replace(/\D/g, '')
  if (digits.length === 11 && /^[\d.\s-]+$/.test(value)) return cpf.isValid(digits) ? digits : null
  const raw = cnpj.strip(value)
  return raw.length === 14 && cnpj.isValid(raw) ? raw : null
}

/** Business's optional CPF or CNPJ: empty becomes null, not sent = keep. */
export const optionalTaxIdField = z
  .string({ error: TAX_ID_INVALID })
  .trim()
  .max(30, TAX_ID_INVALID)
  .nullish()
  .transform((value, ctx) => {
    if (value === undefined) return undefined
    if (!value) return null
    const normalized = normalizeTaxId(value)
    if (normalized === null) {
      ctx.addIssue({ code: 'custom', message: TAX_ID_INVALID })
      return z.NEVER
    }
    return normalized
  })

/** "***.456.789-**": what the client sees of their own CPF. */
export function maskCpf(digits: string | null): string | null {
  if (!digits || digits.length !== 11) return null
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`
}

/**
 * Text for the logs without CPF/CNPJ: any run of 11 to 14 digits (with or
 * without the mask) becomes "[documento]". Phones may go too, which is fine.
 */
export function redactDocuments(text: string): string {
  return text.replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\d{11,14}/g, '[documento]')
}

export const CPF_REQUIRED_TO_BOOK = 'Informe seu CPF para agendar. Ele é pedido uma vez só.'
