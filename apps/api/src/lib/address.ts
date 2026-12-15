import { z } from 'zod'
import type { User } from '../generated/prisma/client.js'

// Client's address (Perfil > Endereço). Optional as a whole, but once the
// client starts filling it in, everything except the complement is required.
// Only the client sees it: never on public routes, for the owner or in logs.

export const BRAZIL_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const

const text = (max: number) =>
  z
    .string({ error: 'Valor inválido' })
    .trim()
    .max(max, `Use no máximo ${max} caracteres`)
    .nullish()
    .transform((value) => value || '')

const REQUIRED = {
  zipCode: 'Informe o CEP',
  street: 'Informe a rua',
  number: 'Informe o número',
  neighborhood: 'Informe o bairro',
  city: 'Informe a cidade',
  state: 'Informe o estado',
} as const

const fields = {
  zipCode: text(9).transform((value) => value.replace(/\D/g, '')),
  street: text(150),
  number: text(20),
  complement: text(100),
  neighborhood: text(100),
  city: text(100),
  state: text(2).transform((value) => value.toUpperCase()),
}

/** The address fields (also used by the business: Ajustes > Dados do negócio). */
export const ADDRESS_FIELDS = Object.keys(fields) as (keyof typeof fields)[]

type AddressValues = { [K in keyof typeof fields]: string }

/** Required fields, valid CEP and state. `always`: even when everything is empty (business). */
function checkAddress(address: AddressValues, ctx: z.RefinementCtx, always: boolean) {
  const started = Object.values(address).some(Boolean)
  if (!started && !always) return

  for (const [field, message] of Object.entries(REQUIRED)) {
    if (!address[field as keyof typeof REQUIRED]) ctx.addIssue({ code: 'custom', path: [field], message })
  }
  if (address.zipCode && !/^\d{8}$/.test(address.zipCode)) {
    ctx.addIssue({ code: 'custom', path: ['zipCode'], message: 'CEP inválido' })
  }
  if (address.state && !(BRAZIL_STATES as readonly string[]).includes(address.state)) {
    ctx.addIssue({ code: 'custom', path: ['state'], message: 'Estado inválido. Use a sigla, ex.: PR' })
  }
}

/**
 * Client's address. All empty = no address (removes it). Returns the values
 * to save, or null to clear them.
 */
export const addressSchema = z
  .object(fields)
  .superRefine((address, ctx) => checkAddress(address, ctx, false))
  .transform((address) => (Object.values(address).some(Boolean) ? address : null))

/** Business's address: CEP, street, number, neighborhood, city and state are required. */
export const establishmentAddressShape = fields
export const checkEstablishmentAddress = (address: AddressValues, ctx: z.RefinementCtx) =>
  checkAddress(address, ctx, true)

export type Address = NonNullable<z.output<typeof addressSchema>>

/** Database columns for an address (all null = no address). */
export function addressColumns(address: Address | null) {
  return {
    addressZipCode: address?.zipCode ?? null,
    addressStreet: address?.street ?? null,
    addressNumber: address?.number ?? null,
    addressComplement: address?.complement || null,
    addressNeighborhood: address?.neighborhood ?? null,
    addressCity: address?.city ?? null,
    addressState: address?.state ?? null,
  }
}

/** The client's own address, for /auth/me (null when there's none). */
export function addressOf(user: User) {
  if (!user.addressZipCode) return null
  return {
    zipCode: user.addressZipCode,
    street: user.addressStreet ?? '',
    number: user.addressNumber ?? '',
    complement: user.addressComplement,
    neighborhood: user.addressNeighborhood ?? '',
    city: user.addressCity ?? '',
    state: user.addressState ?? '',
  }
}

/** The business's address columns (public page, bookings, calendar). */
export const establishmentAddressSelect = {
  zipCode: true,
  street: true,
  number: true,
  complement: true,
  neighborhood: true,
  city: true,
  state: true,
} as const

/**
 * Adds "address": the street line ("Rua X, 123 - Sala 2"), the old single field.
 * Apps installed before the separate fields still read it.
 */
export function withStreetLine<T extends AddressParts>(e: T): T & { address: string | null } {
  return { ...e, address: streetLine(e) }
}

type AddressParts = {
  street: string | null
  number: string | null
  complement: string | null
  neighborhood?: string | null
  city: string | null
  state: string | null
}

/** "Rua Luiz Delfino, 123 - Sala 2" (old addresses may have everything in the street). */
export function streetLine(a: AddressParts): string | null {
  if (!a.street) return null
  return `${a.street}${a.number ? `, ${a.number}` : ''}${a.complement ? ` - ${a.complement}` : ''}`
}

/** "Rua Luiz Delfino, 123 - Sala 2, Centro, Curitiba - PR": for the screens, maps and calendar. */
export function fullAddress(a: AddressParts): string {
  return [streetLine(a), a.neighborhood, [a.city, a.state].filter(Boolean).join(' - ')].filter(Boolean).join(', ')
}
