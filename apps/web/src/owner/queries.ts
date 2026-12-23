import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Contact, SocialLinks } from '../lib/contacts'
import { useAuthedRequest as useOwnerRequest } from '../lib/use-authed-request'
import type { AppointmentServiceLine } from '../lib/services'
import type { EstablishmentType } from '../lib/establishment-types'

// ─── Types ───────────────────────────────────────────────

export type Establishment = SocialLinks & {
  id: string
  name: string
  slug: string
  description: string | null
  logoUrl: string | null
  coverUrl: string | null
  /** Up to 2 numbers, in the order shown on the page */
  contacts: Contact[]
  zipCode: string | null
  street: string | null
  number: string | null
  complement: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  /** CPF or CNPJ without the mask (optional). Only the owner sees it, never the public page */
  taxId: string | null
  /** Null only in old businesses: the owner picks it in Ajustes */
  type: EstablishmentType | null
  /** Position on the map (both or neither). Null = not in the map nor in the distance filter */
  latitude: number | null
  longitude: number | null
}

/** How the address lookup went when saving (null = the address didn't change). */
export type GeocodingOutcome = 'found' | 'not_found' | 'error' | null

/** How much the owner has already set up (for the "first steps" list). */
export type Setup = {
  services: number
  professionals: number
  businessHours: number
}

export type EstablishmentUpdate = Partial<Omit<Establishment, 'id' | 'logoUrl' | 'coverUrl' | 'type' | 'latitude' | 'longitude'>> & {
  type?: EstablishmentType
  /** Only when the owner moved the pin */
  latitude?: number
  longitude?: number
}

export type BusinessDay = {
  weekday: number // 0 = Sunday ... 6 = Saturday
  open: boolean
  opensAt: string | null
  closesAt: string | null
  breakStartsAt: string | null
  breakEndsAt: string | null
}

export type ImageKind = 'logo' | 'cover'

// ─── Establishment ───────────────────────────────────────

const establishmentKey = ['owner', 'establishment']

type EstablishmentResponse = { establishment: Establishment; setup: Setup }

export function useEstablishment() {
  const request = useOwnerRequest()
  return useQuery({
    queryKey: establishmentKey,
    queryFn: () => request<EstablishmentResponse>('/owner/establishment'),
  })
}

/** Puts the updated establishment in the cache, keeping the "setup" numbers. */
function useSetEstablishment() {
  const queryClient = useQueryClient()
  return (establishment: Establishment) =>
    queryClient.setQueryData<EstablishmentResponse>(establishmentKey, (current) =>
      current ? { ...current, establishment } : current,
    )
}

export function useUpdateEstablishment() {
  const request = useOwnerRequest()
  const setEstablishment = useSetEstablishment()

  return useMutation({
    mutationFn: (data: EstablishmentUpdate) =>
      request<{ establishment: Establishment; geocoding: GeocodingOutcome }>('/owner/establishment', {
        method: 'PATCH',
        body: data,
      }),
    onSuccess: ({ establishment }) => setEstablishment(establishment),
  })
}

export function useUploadImage(kind: ImageKind) {
  const request = useOwnerRequest()
  const setEstablishment = useSetEstablishment()

  return useMutation({
    mutationFn: (image: Blob) => {
      const formData = new FormData()
      const ext = image.type === 'image/webp' ? 'webp' : 'jpg'
      formData.append('image', image, `${kind}.${ext}`)
      return request<{ establishment: Establishment }>(`/owner/establishment/${kind}`, {
        method: 'POST',
        formData,
      })
    },
    onSuccess: ({ establishment }) => setEstablishment(establishment),
  })
}

export function useRemoveImage(kind: ImageKind) {
  const request = useOwnerRequest()
  const setEstablishment = useSetEstablishment()

  return useMutation({
    mutationFn: () =>
      request<{ establishment: Establishment }>(`/owner/establishment/${kind}`, { method: 'DELETE' }),
    onSuccess: ({ establishment }) => setEstablishment(establishment),
  })
}

// ─── Business hours ──────────────────────────────────────

const businessHoursKey = ['owner', 'business-hours']

export function useBusinessHours() {
  const request = useOwnerRequest()
  return useQuery({
    queryKey: businessHoursKey,
    queryFn: () => request<{ days: BusinessDay[] }>('/owner/business-hours'),
  })
}

export function useSaveBusinessHours() {
  const request = useOwnerRequest()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (days: BusinessDay[]) =>
      request<{ days: BusinessDay[] }>('/owner/business-hours', { method: 'PUT', body: { days } }),
    onSuccess: (data) => {
      queryClient.setQueryData(businessHoursKey, data)
      queryClient.invalidateQueries({ queryKey: establishmentKey }) // "first steps" count
    },
  })
}

// ─── Services ────────────────────────────────────────────

export type Service = {
  id: string
  name: string
  description: string | null
  priceCents: number
  durationMinutes: number
  /** Part of the duration for cleaning up and getting ready for the next client */
  cleanupMinutes: number
  active: boolean
  /** Active professionals who do this service */
  professionalCount: number
  /** Everyone linked to this service, deactivated professionals included */
  professionalIds: string[]
}

export type ServiceInput = {
  name: string
  description: string | null
  priceCents: number
  durationMinutes: number
  cleanupMinutes: number
  /** Replaces the whole list of professionals who do this service */
  professionalIds?: string[]
  active?: boolean
}

const servicesKey = ['owner', 'services']

export function useServices() {
  const request = useOwnerRequest()
  return useQuery({
    queryKey: servicesKey,
    queryFn: () => request<{ services: Service[] }>('/owner/services'),
  })
}

// ─── Professionals ───────────────────────────────────────

export type Professional = {
  id: string
  name: string
  phone: string | null
  avatarUrl: string | null
  active: boolean
  services: { id: string; name: string; active: boolean }[]
}

export type ProfessionalInput = {
  name: string
  phone: string | null
  serviceIds: string[]
  active?: boolean
}

const professionalsKey = ['owner', 'professionals']

export function useProfessionals() {
  const request = useOwnerRequest()
  return useQuery({
    queryKey: professionalsKey,
    queryFn: () => request<{ professionals: Professional[] }>('/owner/professionals'),
  })
}

// ─── Create, edit and delete (services and professionals) ─

/**
 * Services and professionals are linked (who does what), and both feed the
 * "first steps" count. After any change, reload all three.
 */
function useRefreshTeamData() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: servicesKey }),
      queryClient.invalidateQueries({ queryKey: professionalsKey }),
      queryClient.invalidateQueries({ queryKey: establishmentKey }),
    ])
}

const basePath = { services: '/owner/services', professionals: '/owner/professionals' }

type Inputs = { services: ServiceInput; professionals: ProfessionalInput }

/** What the API answers: { service } or { professional } */
type SaveResult = { service?: Service; professional?: Professional }

/** Creates (no id) or edits (with id) a service or professional. */
export function useSaveItem<K extends keyof Inputs>(kind: K) {
  const request = useOwnerRequest()
  const refresh = useRefreshTeamData()

  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: Inputs[K] }) =>
      request<SaveResult>(id ? `${basePath[kind]}/${id}` : basePath[kind], {
        method: id ? 'PATCH' : 'POST',
        body: data,
      }),
    onSuccess: refresh,
  })
}

/** "Reativar" in the "Desativados" section. */
export function useReactivateItem(kind: keyof Inputs) {
  const request = useOwnerRequest()
  const refresh = useRefreshTeamData()

  return useMutation({
    mutationFn: (id: string) => request(`${basePath[kind]}/${id}`, { method: 'PATCH', body: { active: true } }),
    onSuccess: refresh,
  })
}

export function useDeleteItem(kind: keyof Inputs) {
  const request = useOwnerRequest()
  const refresh = useRefreshTeamData()

  return useMutation({
    mutationFn: (id: string) => request(`${basePath[kind]}/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  })
}

// ─── Professional's photo ────────────────────────────────

/**
 * Sends (image) or removes (null) a professional's photo. Reloads the team
 * and the schedule, which show the photo too.
 */
export function useProfessionalPhoto() {
  const request = useOwnerRequest()
  const refresh = useRefreshTeamData()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, image }: { id: string; image: Blob | null }) => {
      const path = `/owner/professionals/${id}/avatar`
      if (!image) return request<{ professional: Professional }>(path, { method: 'DELETE' })

      const formData = new FormData()
      formData.append('image', image, image.type === 'image/webp' ? 'foto.webp' : 'foto.jpg')
      return request<{ professional: Professional }>(path, { method: 'POST', formData })
    },
    onSuccess: () =>
      Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: appointmentsKey })]),
  })
}

// ─── Schedule (appointments of a day) ────────────────────

export type OwnerAppointmentStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW'

export type OwnerAppointment = {
  id: string
  startsAt: string
  endsAt: string
  status: OwnerAppointmentStatus
  /** Booked by the owner on the schedule (tag "Agendado pelo estabelecimento") */
  bookedByOwner: boolean
  client: { name: string; phone: string | null }
  /** Each service, with its price and the client's plan that covers it (if any) */
  services: AppointmentServiceLine[]
  /** Sum of the prices */
  priceCents: number
  /** What the client pays at the place (the services the plan doesn't cover) */
  payAtPlaceCents: number
  professional: { id: string; name: string; avatarUrl: string | null }
}

type DayResponse = {
  date: string
  /** Today in the establishment's time zone */
  today: string
  timezone: string
  appointments: OwnerAppointment[]
}

const appointmentsKey = ['owner', 'appointments']

/** Appointments of a day ("2026-12-08"). No date = today. */
export function useDayAppointments(date: string | null) {
  const request = useOwnerRequest()
  return useQuery({
    queryKey: [...appointmentsKey, date ?? 'today'],
    queryFn: () => request<DayResponse>(`/owner/appointments${date ? `?date=${date}` : ''}`),
    placeholderData: keepPreviousData, // keeps the old day on screen while the next one loads
    staleTime: 0,
  })
}

export function useSetAppointmentStatus() {
  const request = useOwnerRequest()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'CANCELLED' | 'COMPLETED' | 'NO_SHOW' }) =>
      request<{ appointment: OwnerAppointment }>(`/owner/appointments/${id}`, { method: 'PATCH', body: { status } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: appointmentsKey }),
  })
}

// ─── Reviews ─────────────────────────────────────────────

export type OwnerReview = {
  id: string
  rating: number
  comment: string | null
  reply: string | null
  repliedAt: string | null
  createdAt: string
  /** Full name (the public page shows only "Lucas A.") */
  clientName: string
  clientAvatarUrl: string | null
  serviceName: string
  appointmentStartsAt: string
}

type OwnerReviewsPage = {
  summary: { average: number | null; count: number }
  reviews: OwnerReview[]
  hasMore: boolean
}

const reviewsKey = ['owner', 'reviews']

/** Average and reviews, 20 at a time ("Carregar mais"). */
export function useOwnerReviews() {
  const request = useOwnerRequest()
  return useInfiniteQuery({
    queryKey: reviewsKey,
    queryFn: ({ pageParam }) => request<OwnerReviewsPage>(`/owner/reviews?page=${pageParam}`),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length + 1 : undefined),
  })
}

/** Replies to a review (the first time) or edits the reply. */
export function useReplyReview() {
  const request = useOwnerRequest()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reply }: { id: string; reply: string }) =>
      request(`/owner/reviews/${id}/reply`, { method: 'PUT', body: { reply } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reviewsKey })
      queryClient.invalidateQueries({ queryKey: ['public'] })
    },
  })
}

// ─── Subscription plans ──────────────────────────────────

export type OwnerPlanItem = {
  serviceId: string
  serviceName: string
  /** null = unlimited */
  quantityPerMonth: number | null
  /** Only for unlimited; null = no weekly limit */
  maxPerWeek: number | null
  /** The service was deleted (the plan keeps it for history) */
  serviceDeleted: boolean
}

export type OwnerPlan = {
  id: string
  name: string
  description: string | null
  priceCents: number
  active: boolean
  items: OwnerPlanItem[]
  /** Subscriptions in good standing or with a pending payment */
  subscriberCount: number
  /** Has subscribers: services can't change (the price can; current subscribers keep theirs) */
  locked: boolean
}

export type PlanInput = {
  name?: string
  description?: string
  priceCents?: number
  active?: boolean
  items?: { serviceId: string; quantityPerMonth: number | null; maxPerWeek: number | null }[]
}

export type Subscriber = {
  id: string
  status: 'ACTIVE' | 'PAST_DUE' | 'CANCELED'
  cancelAtPeriodEnd: boolean
  currentPeriodEnd: string
  /** What this subscriber pays (may differ from the plan's current price) */
  priceCents: number
  createdAt: string
  client: { name: string; phone: string | null; avatarUrl: string | null }
}

const plansKey = ['owner', 'plans']

export function usePlans() {
  const request = useOwnerRequest()
  return useQuery({
    queryKey: plansKey,
    /** canSell false: no active Stripe account, clients can't subscribe */
    queryFn: () => request<{ plans: OwnerPlan[]; canSell: boolean }>('/owner/plans'),
  })
}

export function usePlanSubscribers(planId: string) {
  const request = useOwnerRequest()
  return useQuery({
    queryKey: [...plansKey, planId, 'subscribers'],
    queryFn: () => request<{ subscribers: Subscriber[] }>(`/owner/plans/${planId}/subscribers`),
  })
}

export function useSavePlan() {
  const request = useOwnerRequest()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: PlanInput }) =>
      request<{ plan: OwnerPlan }>(id ? `/owner/plans/${id}` : '/owner/plans', {
        method: id ? 'PATCH' : 'POST',
        body: data,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: plansKey })
      queryClient.invalidateQueries({ queryKey: ['public'] }) // the business's page
    },
  })
}

export function useDeletePlan() {
  const request = useOwnerRequest()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => request(`/owner/plans/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: plansKey })
      queryClient.invalidateQueries({ queryKey: ['public'] })
    },
  })
}

// ─── Receber pagamentos (Stripe Connect) ─────────────────

export type PaymentsAccountState = 'NOT_CONNECTED' | 'PENDING' | 'ACTIVE'

export type PaymentsAccount = {
  state: PaymentsAccountState
  /** Demo account: can't connect */
  demo: boolean
  /** false: online payment off (Stripe not set up) or demo */
  available: boolean
}

const paymentsAccountKey = ['owner', 'payments-account']

/** poll: just back from Stripe's sign-up, checks again every 5 s while it's pending. */
export function usePaymentsAccount(poll = false) {
  const request = useOwnerRequest()
  return useQuery({
    queryKey: paymentsAccountKey,
    queryFn: () => request<PaymentsAccount>('/owner/payments-account'),
    refetchInterval: (query) => (poll && query.state.data?.state === 'PENDING' ? 5000 : false),
  })
}

/** A single-use link to Stripe: its sign-up page, or the business's dashboard there. */
export function usePaymentsLink() {
  const request = useOwnerRequest()
  return useMutation({
    mutationFn: (kind: 'onboarding' | 'dashboard') =>
      request<{ url: string }>(`/owner/payments-account/${kind}-link`, { method: 'POST' }),
  })
}

// ─── Resumo (results) ────────────────────────────────────

export type ReportPeriodKey = 'today' | 'week' | 'month' | 'last-month' | 'custom'
export type ReportQuery = { period: ReportPeriodKey; from?: string; to?: string }

export type ReportTotals = {
  totalCents: number
  servicesCents: number
  plansCents: number
  attended: number
  paidAttended: number
  averageTicketCents: number | null
  cancelled: number
  noShows: number
}

export type Report = {
  period: {
    key: ReportPeriodKey
    from: string
    to: string
    /** "em relação à semana passada" */
    comparison: string
    previous: { from: string; to: string }
  }
  totals: ReportTotals
  previous: ReportTotals
  /** % of change for each number; null = nothing to compare with */
  changes: Record<keyof ReportTotals, number | null>
  /** Bookings of the period that haven't happened yet (null when the period is over) */
  forecast: { servicesCents: number; appointments: number } | null
  chart: {
    groupBy: 'day' | 'month'
    /** date: "2026-12-16" (by day) or "2026-12" (by month) */
    points: { date: string; servicesCents: number; plansCents: number; totalCents: number }[]
  }
  services: { id: string; name: string; count: number; coveredByPlan: number; revenueCents: number }[]
  professionals: { id: string; name: string; attended: number; revenueCents: number }[]
  busiest: {
    byHour: { hour: number; attended: number }[]
    byWeekday: { weekday: number; label: string; attended: number }[]
  }
}

export function useReport(query: ReportQuery, enabled = true) {
  const request = useOwnerRequest()
  const params = new URLSearchParams(
    Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1])),
  )
  return useQuery({
    queryKey: ['owner', 'report', params.toString()],
    queryFn: () => request<Report>(`/owner/reports?${params}`),
    enabled,
    // Switching the period keeps the old numbers on screen until the new ones arrive
    placeholderData: keepPreviousData,
  })
}

// ─── New booking by the owner ────────────────────────────

/** A client of this business: an account that booked here, or one without login created here. */
export type ClientSuggestion = { id: string; name: string; phone: string | null; hasAccount: boolean }

export function useClientSuggestions(search: string) {
  const request = useOwnerRequest()
  const term = search.trim()
  return useQuery({
    queryKey: ['owner', 'clients', term],
    queryFn: () => request<{ clients: ClientSuggestion[] }>(`/owner/clients?busca=${encodeURIComponent(term)}`),
    enabled: term.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export type OwnerCoverage = { serviceId: string; planName: string | null; limitReached: 'month' | 'week' | null }

/** What the plan of a client with an account would cover (only for accounts). */
export function useOwnerCoverage(params: { clientId: string | null; serviceIds: string[]; date: string; time: string | null }) {
  const request = useOwnerRequest()
  const { clientId, serviceIds, date, time } = params
  const query = new URLSearchParams({ serviceIds: serviceIds.join(','), date, time: time ?? '' })
  return useQuery({
    queryKey: ['owner', 'coverage', clientId, query.toString()],
    queryFn: () => request<{ services: OwnerCoverage[] }>(`/owner/clients/${clientId}/coverage?${query}`),
    enabled: Boolean(clientId && time && serviceIds.length),
    staleTime: 0,
  })
}

export type OwnerFreeTime = {
  time: string
  /** Who is free at this time, the suggested one first (fewest bookings that day) */
  professionalIds: string[]
}

/** Free times of a day. professionalId null = "Qualquer um" (everyone who does all the services, together). */
export function useOwnerFreeTimes(params: { serviceIds: string[]; professionalId: string | null; date: string; enabled: boolean }) {
  const request = useOwnerRequest()
  const { serviceIds, professionalId, date, enabled } = params
  const query = new URLSearchParams({ serviceIds: serviceIds.join(','), date })
  if (professionalId) query.set('professionalId', professionalId)
  return useQuery({
    queryKey: ['owner', 'availability', query.toString()],
    queryFn: () => request<{ date: string; times: OwnerFreeTime[] }>(`/owner/availability?${query}`),
    enabled: enabled && serviceIds.length > 0,
    staleTime: 0,
  })
}

/** "Outro horário" with "Qualquer um": who has nothing at that time (the suggested one first). */
export function useOwnerFitIn(params: { serviceIds: string[]; date: string; time: string | null; enabled: boolean }) {
  const request = useOwnerRequest()
  const { serviceIds, date, time, enabled } = params
  const query = new URLSearchParams({ serviceIds: serviceIds.join(','), date, time: time ?? '' })
  return useQuery({
    queryKey: ['owner', 'availability', 'fit-in', query.toString()],
    queryFn: () => request<{ professionalIds: string[] }>(`/owner/availability/fit-in?${query}`),
    enabled: enabled && Boolean(time) && serviceIds.length > 0,
    staleTime: 0,
  })
}

export type OwnerBookingInput = {
  client: { type: 'account'; id: string } | { type: 'no-login'; name: string; phone: string }
  serviceIds: string[]
  /** With anyProfessional: the one picked on the screen (another free one is taken if it's no longer free) */
  professionalId: string
  anyProfessional: boolean
  date: string
  time: string
  /** "Outro horário": a fit-in, even outside business hours */
  custom: boolean
}

export type OwnerBookingResult = {
  appointment: {
    id: string
    startsAt: string
    endsAt: string
    client: { name: string; phone: string | null; hasAccount: boolean }
    professional: { id: string; name: string }
    services: AppointmentServiceLine[]
    priceCents: number
    payAtPlaceCents: number
  }
  /** "Qualquer um": the professional picked was taken a moment ago, so another free one got it */
  professionalChanged: boolean
  establishment: {
    name: string
    timezone: string
    street: string | null
    number: string | null
    complement: string | null
    neighborhood: string | null
    city: string | null
    state: string | null
    zipCode: string | null
  }
}

export function useCreateOwnerBooking() {
  const request = useOwnerRequest()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: OwnerBookingInput) =>
      request<OwnerBookingResult>('/owner/appointments', { method: 'POST', body: input }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: appointmentsKey })
      queryClient.invalidateQueries({ queryKey: ['owner', 'report'] })
      queryClient.invalidateQueries({ queryKey: ['owner', 'clients'] })
      queryClient.invalidateQueries({ queryKey: ['public', 'availability'] })
      queryClient.invalidateQueries({ queryKey: ['owner', 'availability'] })
    },
  })
}
