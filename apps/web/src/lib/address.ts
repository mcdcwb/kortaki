import type { Address } from '../auth/types'
import { formatZipCode } from './format'

// Client's address form (Perfil > Endereço): same rules as the API.

export const BRAZIL_STATES = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')

export type AddressForm = {
  zipCode: string
  street: string
  number: string
  complement: string
  neighborhood: string
  city: string
  state: string
}

export const emptyAddressForm: AddressForm = {
  zipCode: '',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city: '',
  state: '',
}

export function toAddressForm(address: Address | null): AddressForm {
  if (!address) return emptyAddressForm
  return { ...address, zipCode: formatZipCode(address.zipCode), complement: address.complement ?? '' }
}

const REQUIRED: [keyof AddressForm, string][] = [
  ['zipCode', 'Informe o CEP'],
  ['street', 'Informe a rua'],
  ['number', 'Informe o número'],
  ['neighborhood', 'Informe o bairro'],
  ['city', 'Informe a cidade'],
  ['state', 'Informe o estado'],
]

/**
 * Error per field. The client's address is optional, but once they start
 * filling it in, everything except the complement is required. The
 * business's (`required`) always needs them.
 */
export function addressErrors(
  form: AddressForm,
  { required = false } = {},
): Partial<Record<keyof AddressForm, string>> {
  const started = Object.values(form).some((value) => value.trim())
  if (!started && !required) return {}

  const errors: Partial<Record<keyof AddressForm, string>> = {}
  for (const [field, message] of REQUIRED) {
    if (!form[field].trim()) errors[field] = message
  }
  if (!errors.zipCode && form.zipCode.replace(/\D/g, '').length !== 8) errors.zipCode = 'CEP inválido'
  if (!errors.state && !BRAZIL_STATES.includes(form.state.trim().toUpperCase())) {
    errors.state = 'Estado inválido. Use a sigla, ex.: PR'
  }
  return errors
}

/** One line for the collapsed section: "Rua Luiz Delfino, 123 - Curitiba/PR". */
export function addressSummary(address: Address): string {
  return `${address.street}, ${address.number} - ${address.city}/${address.state}`
}

/** Only the address fields of a bigger form (e.g. the business's data). */
export function pickAddress(values: AddressForm): AddressForm {
  const { zipCode, street, number, complement, neighborhood, city, state } = values
  return { zipCode, street, number, complement, neighborhood, city, state }
}

// ─── A business's address on the screens ─────────────────

/** Address fields of a business, as the API sends them. */
export type PlaceAddress = {
  street: string | null
  number: string | null
  complement: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
}

/** "Rua Luiz Delfino, 123 - Sala 2" (old addresses may have everything in the street). */
export function streetLine(a: PlaceAddress): string {
  if (!a.street) return ''
  return `${a.street}${a.number ? `, ${a.number}` : ''}${a.complement ? ` - ${a.complement}` : ''}`
}

/**
 * "Rua Luiz Delfino, 123 - Sala 2, Centro, Curitiba - PR": shown on the page,
 * the bookings and the calendar, and searched in the map apps (with number and
 * neighborhood, so they find the right place).
 */
export function fullAddress(a: PlaceAddress): string {
  return [streetLine(a), a.neighborhood, [a.city, a.state].filter(Boolean).join(' - ')].filter(Boolean).join(', ')
}

/**
 * The business's saved address has everything required? (Old addresses,
 * from before the separate fields, may lack the number or the neighborhood.)
 */
export function isAddressComplete(a: PlaceAddress & { zipCode: string | null }): boolean {
  return Boolean(a.zipCode && a.street && a.number && a.neighborhood && a.city && a.state)
}

/** The business's saved address in the form (empty fields where there's nothing). */
export function placeToAddressForm(a: PlaceAddress & { zipCode: string | null }): AddressForm {
  return {
    zipCode: a.zipCode ? formatZipCode(a.zipCode) : '',
    street: a.street ?? '',
    number: a.number ?? '',
    complement: a.complement ?? '',
    neighborhood: a.neighborhood ?? '',
    city: a.city ?? '',
    state: a.state ?? '',
  }
}
