import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/auth-context'
import type { Address, User } from '../auth/types'
import type { AppointmentServiceLine } from '../lib/services'
import { useAuthedRequest } from '../lib/use-authed-request'

export type AppointmentStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW'

export type ClientAppointment = {
  id: string
  startsAt: string
  endsAt: string
  status: AppointmentStatus
  /** Each service, with its price and the plan that covers it (if any) */
  services: AppointmentServiceLine[]
  /** Sum of the prices */
  priceCents: number
  /** What's paid at the place (the services the plan doesn't cover) */
  payAtPlaceCents: number
  professional: { id: string; name: string; avatarUrl: string | null }
  establishment: {
    name: string
    slug: string
    logoUrl: string | null
    street: string | null
    number: string | null
    complement: string | null
    neighborhood: string | null
    city: string | null
    state: string | null
    timezone: string
  }
  /** .ics file for "Adicionar à agenda" (only on upcoming bookings) */
  calendarPath?: string
  /** The client's review of this booking, if any */
  review: OwnReview | null
  /** History: can still review (or edit the review) — completed, up to 30 days after */
  canReview?: boolean
}

export type OwnReview = {
  id: string
  rating: number
  comment: string | null
  reply: string | null
  repliedAt: string | null
}

/** "Agendar novamente": the client's latest booking (not cancelled; a completed one first). */
export type LastAppointment = {
  id: string
  startsAt: string
  status: AppointmentStatus
  /** Every service of that booking, as it was */
  services: { id: string; name: string }[]
  professional: { id: string; name: string; avatarUrl: string | null }
  establishment: FavoriteEstablishment & { timezone: string }
  /** What the booking opens with: whatever no longer exists is left out */
  rebook: { serviceIds: string[]; professionalId: string | null }
}

const appointmentsKey = ['client', 'appointments']
const lastKey = ['client', 'last-appointment']

export function useMyAppointments() {
  const request = useAuthedRequest()
  return useQuery({
    queryKey: appointmentsKey,
    queryFn: () => request<{ upcoming: ClientAppointment[]; past: ClientAppointment[] }>('/appointments'),
    staleTime: 0, // always fresh when opening the screen
  })
}

export function useLastAppointment() {
  const request = useAuthedRequest()
  return useQuery({
    queryKey: lastKey,
    queryFn: () => request<{ appointment: LastAppointment | null }>('/appointments/last'),
  })
}

/** Booking page with the same services and professional already chosen (only the day and time left). */
export function rebookPath({ establishment, rebook }: LastAppointment): string {
  if (rebook.serviceIds.length === 0) return `/${establishment.slug}/agendar`
  const params = new URLSearchParams({ servicos: rebook.serviceIds.join(',') })
  if (rebook.professionalId) params.set('profissional', rebook.professionalId)
  return `/${establishment.slug}/agendar?${params}`
}

export function useCancelAppointment() {
  const request = useAuthedRequest()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: string) => request(`/appointments/${id}/cancel`, { method: 'POST' }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: appointmentsKey })
      queryClient.invalidateQueries({ queryKey: ['public', 'availability'] }) // the time is free again
      queryClient.invalidateQueries({ queryKey: ['client', 'subscriptions'] }) // a plan use comes back
    },
  })
}

/** Only the phone: name and CPF are changed by the support. */
export function useUpdateProfile() {
  const request = useAuthedRequest()
  const { updateUser } = useAuth()

  return useMutation({
    mutationFn: (data: { phone: string }) => request<{ user: User }>('/auth/me', { method: 'PATCH', body: data }),
    onSuccess: ({ user }) => updateUser(user),
  })
}

/** Accounts from before the CPF existed: informed once, then locked. */
export function useAddCpf() {
  const request = useAuthedRequest()
  const { updateUser } = useAuth()

  return useMutation({
    mutationFn: (cpf: string) => request<{ user: User }>('/auth/me/cpf', { method: 'POST', body: { cpf } }),
    onSuccess: ({ user }) => updateUser(user),
  })
}

/** Saves the whole address (Perfil > Endereço). */
export function useSaveAddress() {
  const request = useAuthedRequest()
  const { updateUser } = useAuth()

  return useMutation({
    mutationFn: (address: Omit<Address, 'complement'> & { complement: string }) =>
      request<{ user: User }>('/auth/me/address', { method: 'PUT', body: address }),
    onSuccess: ({ user }) => updateUser(user),
  })
}

export function useRemoveAddress() {
  const request = useAuthedRequest()
  const { updateUser } = useAuth()

  return useMutation({
    mutationFn: () => request<{ user: User }>('/auth/me/address', { method: 'DELETE' }),
    onSuccess: ({ user }) => updateUser(user),
  })
}

export function useChangeEmail() {
  const request = useAuthedRequest()
  const { updateUser } = useAuth()

  return useMutation({
    mutationFn: (data: { email: string; currentPassword: string }) =>
      request<{ user: User }>('/auth/me/email', { method: 'PATCH', body: data }),
    onSuccess: ({ user }) => updateUser(user),
  })
}

export function useChangePassword() {
  const request = useAuthedRequest()

  return useMutation({
    mutationFn: (data: { currentPassword: string; newPassword: string; newPasswordConfirmation: string }) =>
      request<void>('/auth/me/password', { method: 'PATCH', body: data }),
  })
}

// ─── Profile photo ───────────────────────────────────────

export function useUploadAvatar() {
  const request = useAuthedRequest()
  const { updateUser } = useAuth()

  return useMutation({
    mutationFn: (image: Blob) => {
      const formData = new FormData()
      formData.append('image', image, image.type === 'image/webp' ? 'foto.webp' : 'foto.jpg')
      return request<{ user: User }>('/auth/me/avatar', { method: 'POST', formData })
    },
    onSuccess: ({ user }) => updateUser(user),
  })
}

export function useRemoveAvatar() {
  const request = useAuthedRequest()
  const { updateUser } = useAuth()

  return useMutation({
    mutationFn: () => request<{ user: User }>('/auth/me/avatar', { method: 'DELETE' }),
    onSuccess: ({ user }) => updateUser(user),
  })
}

// ─── Favorites ───────────────────────────────────────────

export type FavoriteEstablishment = {
  name: string
  slug: string
  logoUrl: string | null
  city: string | null
  state: string | null
}

type FavoritesData = { establishments: FavoriteEstablishment[] }

const favoritesKey = ['client', 'favorites']

/** The client's favorites. Only asks the API when a client is logged in. */
export function useFavorites() {
  const request = useAuthedRequest()
  const { user } = useAuth()

  return useQuery({
    queryKey: favoritesKey,
    queryFn: () => request<FavoritesData>('/favorites'),
    enabled: user?.role === 'CLIENT',
  })
}

/**
 * Adds or removes a favorite. The heart changes at once on screen; if the
 * API fails, it goes back to how it was.
 */
export function useToggleFavorite() {
  const request = useAuthedRequest()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ establishment, favorite }: { establishment: FavoriteEstablishment; favorite: boolean }) =>
      request(`/favorites/${establishment.slug}`, { method: favorite ? 'PUT' : 'DELETE' }),
    onMutate: async ({ establishment, favorite }) => {
      await queryClient.cancelQueries({ queryKey: favoritesKey })
      const previous = queryClient.getQueryData<FavoritesData>(favoritesKey)
      queryClient.setQueryData<FavoritesData>(favoritesKey, (current) => {
        const others = (current?.establishments ?? []).filter((e) => e.slug !== establishment.slug)
        return { establishments: favorite ? [establishment, ...others] : others }
      })
      return { previous }
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(favoritesKey, context.previous)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: favoritesKey }),
  })
}

// ─── Reviews ─────────────────────────────────────────────

/** The latest completed visit not reviewed yet (card on "Início"). */
export type PendingReview = {
  id: string
  startsAt: string
  endsAt: string
  /** "Corte e Barba" (every service of the booking) */
  serviceName: string
  professional: { name: string; avatarUrl: string | null }
  establishment: { name: string; slug: string; logoUrl: string | null; timezone: string }
}

const pendingReviewKey = ['client', 'pending-review']

export function usePendingReview() {
  const request = useAuthedRequest()
  return useQuery({
    queryKey: pendingReviewKey,
    queryFn: () => request<{ appointment: PendingReview | null }>('/reviews/pending'),
  })
}

export type ReviewInput = { rating: number; comment: string }

/** Creates, edits or deletes the review; then refreshes the lists and the business's page. */
export function useSaveReview() {
  const request = useAuthedRequest()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (
      action:
        | { kind: 'create'; appointmentId: string; data: ReviewInput }
        | { kind: 'update'; reviewId: string; data: ReviewInput }
        | { kind: 'delete'; reviewId: string },
    ) => {
      if (action.kind === 'create') {
        return request('/reviews', { method: 'POST', body: { appointmentId: action.appointmentId, ...action.data } })
      }
      if (action.kind === 'update') {
        return request(`/reviews/${action.reviewId}`, { method: 'PATCH', body: action.data })
      }
      return request(`/reviews/${action.reviewId}`, { method: 'DELETE' })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: appointmentsKey })
      queryClient.invalidateQueries({ queryKey: pendingReviewKey })
      queryClient.invalidateQueries({ queryKey: ['public', 'page'] })
      queryClient.invalidateQueries({ queryKey: ['public', 'reviews'] })
    },
  })
}

// ─── Subscription plans ──────────────────────────────────

export type SubscriptionItemUsage = {
  serviceId: string
  serviceName: string
  quantityPerMonth: number | null
  maxPerWeek: number | null
  /** Covered bookings this month (cancelled ones don't count) */
  used: number
  /** null = unlimited */
  remaining: number | null
  /** Only with a weekly limit */
  usedThisWeek: number | null
}

export type MySubscription = {
  id: string
  status: 'ACTIVE' | 'PAST_DUE'
  currentPeriodStart: string
  currentPeriodEnd: string
  cancelAtPeriodEnd: boolean
  /** Charge that failed: Stripe's page to pay it */
  pendingInvoiceUrl: string | null
  createdAt: string
  plan: { id: string; name: string; priceCents: number }
  establishment: { name: string; slug: string; logoUrl: string | null }
  items: SubscriptionItemUsage[]
}

export const subscriptionsKey = ['client', 'subscriptions']

export function useMySubscriptions(options: { enabled?: boolean; refetchInterval?: number | false } = {}) {
  const request = useAuthedRequest()
  const { user } = useAuth()
  return useQuery({
    queryKey: subscriptionsKey,
    queryFn: () => request<{ subscriptions: MySubscription[] }>('/subscriptions'),
    enabled: user?.role === 'CLIENT' && options.enabled !== false,
    refetchInterval: options.refetchInterval,
  })
}

/** Opens Stripe's payment page for the plan. */
export function useSubscribe() {
  const request = useAuthedRequest()
  return useMutation({
    mutationFn: async (planId: string) => {
      const { url } = await request<{ url: string }>('/subscriptions/checkout', { method: 'POST', body: { planId } })
      window.location.assign(url)
      // Keeps "Aguarde..." on the button while the browser leaves for Stripe
      await new Promise(() => {})
    },
  })
}

export function useCancelSubscription() {
  const request = useAuthedRequest()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => request(`/subscriptions/${id}/cancel`, { method: 'POST' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: subscriptionsKey }),
  })
}
