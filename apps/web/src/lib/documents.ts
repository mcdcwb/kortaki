import { cnpj, cpf } from 'cpf-cnpj-validator'
import { ApiError } from './api'

// CPF of the clients and CPF/CNPJ of the businesses: mask while typing and
// the same check as the API (cpf-cnpj-validator), so the error shows up
// before sending.

export const CPF_INVALID = 'CPF inválido'
export const TAX_ID_INVALID = 'CPF ou CNPJ inválido'
export const CPF_LOCKED = 'Para alterar nome ou CPF, fale com o suporte'

/** "12345678909" -> "123.456.789-09" while the user types. */
export function formatCpf(value: string): string {
  const d = value.replace(/\D/g, '').slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
}

/** "12ABC34501DE35" -> "12.ABC.345/01DE-35" while the user types (the CNPJ can have letters since 2026). */
function formatCnpj(raw: string): string {
  const c = raw.slice(0, 14)
  if (c.length <= 2) return c
  if (c.length <= 5) return `${c.slice(0, 2)}.${c.slice(2)}`
  if (c.length <= 8) return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5)}`
  if (c.length <= 12) return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8)}`
  return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`
}

/**
 * "CPF ou CNPJ" field: up to 11 digits it's a CPF (000.000.000-00); with more
 * characters, or a letter, it becomes a CNPJ (00.000.000/0000-00).
 */
export function formatTaxId(value: string): string {
  const raw = value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 14)
  if (raw.length <= 11 && /^\d*$/.test(raw)) return formatCpf(raw)
  return formatCnpj(raw)
}

export const isValidCpf = (value: string) => {
  const digits = value.replace(/\D/g, '')
  return digits.length === 11 && cpf.isValid(digits)
}

/** Empty is fine (the field is optional). */
export function isValidTaxId(value: string): boolean {
  const raw = value.toUpperCase().replace(/[^0-9A-Z]/g, '')
  if (!raw) return true
  if (raw.length === 11 && /^\d+$/.test(raw)) return cpf.isValid(raw)
  return raw.length === 14 && cnpj.isValid(raw)
}

/**
 * Checks fields on the phone before calling the API. Throws the same kind of
 * error the API would, so useFormSubmit shows the message under the field.
 */
export function checkFields(errors: Record<string, string | false | null | undefined>) {
  const fieldErrors = Object.fromEntries(Object.entries(errors).filter(([, message]) => message)) as Record<string, string>
  if (Object.keys(fieldErrors).length > 0) throw new ApiError(400, 'Confira os dados informados', fieldErrors)
}

/** Demo accounts (npm run db:seed) keep the same email and password. */
export const isDemoAccount = (email: string | undefined) => Boolean(email?.endsWith('@kortaki.demo'))
