import type { EstablishmentType } from '../lib/establishment-types'

export type UserRole = 'CLIENT' | 'OWNER'

export type User = {
  id: string
  name: string
  email: string
  phone: string | null
  /** CPF partly hidden ("***.456.789-**"); the API never sends it whole. null = not informed yet (old accounts) */
  cpfMasked: string | null
  /** Client's own address (Perfil); null = none saved */
  address: Address | null
  /** Profile photo */
  avatarUrl: string | null
  role: UserRole
}

export type AuthResponse = {
  token: string
  user: User
}

export type Address = {
  /** Only digits */
  zipCode: string
  street: string
  number: string
  complement: string | null
  neighborhood: string
  city: string
  /** "PR" */
  state: string
}

type AccountInput = {
  name: string
  email: string
  phone: string
  password: string
}

export type RegisterClientInput = AccountInput & {
  cpf: string
}

export type RegisterBusinessInput = AccountInput & {
  businessName: string
  businessType: EstablishmentType | ''
  /** The business's CPF or CNPJ (optional) */
  taxId: string
}
