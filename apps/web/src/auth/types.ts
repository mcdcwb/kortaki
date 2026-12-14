export type UserRole = 'CLIENT' | 'OWNER'

export type User = {
  id: string
  name: string
  email: string
  phone: string | null
  /** Profile photo */
  avatarUrl: string | null
  role: UserRole
}

export type AuthResponse = {
  token: string
  user: User
}

export type RegisterClientInput = {
  name: string
  email: string
  phone: string
  password: string
}

export type RegisterBusinessInput = RegisterClientInput & {
  businessName: string
}
