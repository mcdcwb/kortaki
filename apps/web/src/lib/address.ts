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
 * Error per field. The address is optional, but once the client starts
 * filling it in, everything except the complement is required.
 */
export function addressErrors(form: AddressForm): Partial<Record<keyof AddressForm, string>> {
  const started = Object.values(form).some((value) => value.trim())
  if (!started) return {}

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
