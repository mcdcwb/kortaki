import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReviewView } from '../components/ReviewItem'
import { apiRequest } from '../lib/api'
import type { AppointmentServiceLine } from '../lib/services'
import type { Contact, SocialLinks } from '../lib/contacts'
import { useAuthedRequest } from '../lib/use-authed-request'

// Data of the public establishment page and of booking (client side).

export type BusinessDay = {
  weekday: number // 0 = Sunday ... 6 = Saturday
  open: boolean
  opensAt: string | null
  closesAt: string | null
  breakStartsAt: string | null
  breakEndsAt: string | null
}

export type PublicService = {
  id: string
  name: string
  description: string | null
  priceCents: number
  durationMinutes: number
  /** Part of the duration for cleaning up; with several services, only counts on the last */
  cleanupMinutes: number
  /** Who does this service */
  professionalIds: string[]
}

export type PublicProfessional = { id: string; name: string; avatarUrl: string | null }

export type PublicPage = {
  establishment: SocialLinks & {
    name: string
    slug: string
    description: string | null
    logoUrl: string | null
    coverUrl: string | null
    contacts: Contact[]
    /** The demo barbershop: phones and address are fictional (the buttons don't open anything) */
    demo?: boolean
    /** A fictional business of the search: nobody books there (the page points to the demo barbershop) */
    fictional?: boolean
    street: string | null
    number: string | null
    complement: string | null
    neighborhood: string | null
    city: string | null
    state: string | null
    zipCode: string | null
  }
  businessHours: BusinessDay[]
  /** In the business's list order (it also decides which service is "the last" in a booking) */
  services: PublicService[]
  professionals: PublicProfessional[]
  /** Average stars (null without reviews) and how many */
  rating: RatingSummary
  /** The 3 most recent reviews */
  latestReviews: PublicReview[]
  /** Active subscription plans */
  plans: PublicPlan[]
  /** Same as each plan's canSubscribe (kept for apps installed before it) */
  paymentsEnabled: boolean
  /** Days open for booking, e.g. "2026-12-07" to "2027-01-05" */
  bookingWindow: { firstDay: string; lastDay: string }
}

export type PlanItem = {
  serviceId: string
  serviceName: string
  /** null = unlimited */
  quantityPerMonth: number | null
  /** Only for unlimited; null = no weekly limit */
  maxPerWeek: number | null
}

export type PublicPlan = {
  id: string
  name: string
  description: string | null
  priceCents: number
  items: PlanItem[]
  /** false: no "Assinar" (the business has no active account to receive the payments) */
  canSubscribe: boolean
}

export type RatingSummary = { average: number | null; count: number }

export type PublicReview = ReviewView & { repliedAt: string | null }

type ReviewsPage = {
  establishment: { name: string; slug: string }
  rating: RatingSummary
  reviews: PublicReview[]
  hasMore: boolean
}

/** Every review of the business, 20 at a time ("Carregar mais"). */
export function usePublicReviews(slug: string) {
  return useInfiniteQuery({
    queryKey: ['public', 'reviews', slug],
    queryFn: ({ pageParam }) =>
      apiRequest<ReviewsPage>(`/public/establishments/${encodeURIComponent(slug)}/reviews?page=${pageParam}`),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length + 1 : undefined),
  })
}

export function usePublicPage(slug: string) {
  return useQuery({
    queryKey: ['public', 'page', slug],
    queryFn: () => apiRequest<PublicPage>(`/public/establishments/${encodeURIComponent(slug)}`),
  })
}

type AvailabilityParams = {
  slug: string
  /** One or more services booked together */
  serviceIds: string[]
  /** null = "qualquer um" */
  professionalId: string | null
  date: string
}

/** Free times of a day (also fetched on the spot, e.g. after changing the services on the confirmation). */
export function freeTimesQuery({ slug, serviceIds, professionalId, date }: AvailabilityParams) {
  const query = new URLSearchParams({ serviceIds: serviceIds.join(','), date })
  if (professionalId) query.set('professionalId', professionalId)

  return {
    queryKey: ['public', 'availability', slug, serviceIds.join(','), professionalId, date],
    queryFn: () =>
      apiRequest<{ times: string[] }>(`/public/establishments/${encodeURIComponent(slug)}/availability?${query}`),
  }
}

export function useFreeTimes(params: AvailabilityParams) {
  return useQuery({
    ...freeTimesQuery(params),
    staleTime: 15_000, // times change as other clients book
  })
}

export type BookedAppointment = {
  id: string
  startsAt: string
  endsAt: string
  /** Each service, with its price and the plan that covers it (if any) */
  services: AppointmentServiceLine[]
  /** Sum of the prices */
  priceCents: number
  /** What's paid at the place (the services the plan doesn't cover) */
  payAtPlaceCents: number
  professional: { id: string; name: string }
  /** .ics file for "Adicionar à agenda" */
  calendarPath: string
}

export type BookingInput = {
  serviceIds: string[]
  professionalId: string | null
  date: string
  time: string
}

export function useBookAppointment() {
  const request = useAuthedRequest() // expired login: the button turns into "Entrar para confirmar"
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: BookingInput) =>
      request<{ appointment: BookedAppointment }>('/appointments', { method: 'POST', body: data }),
    // Booked or not (time taken), the free times have changed
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['public', 'availability'] })
      queryClient.invalidateQueries({ queryKey: ['client'] }) // "my bookings" and "recent places"
    },
  })
}

export type ServiceCoverage = {
  serviceId: string
  /** Covered by this plan on that day (R$ 0,00) */
  planName: string | null
  /** In the plan, but the limit of that month (or week) was already used: normal price */
  limitReached: 'month' | 'week' | null
}

/** Which of these services would the client's plan cover on that day? (only asked for a logged-in client) */
export function useCoverage(params: { serviceIds: string[]; date: string; time: string }, enabled: boolean) {
  const request = useAuthedRequest()
  const ids = params.serviceIds.join(',')
  const query = new URLSearchParams({ serviceIds: ids, date: params.date, time: params.time })
  return useQuery({
    queryKey: ['client', 'coverage', ids, params.date, params.time],
    queryFn: () => request<{ services: ServiceCoverage[] }>(`/appointments/coverage?${query}`),
    enabled,
    staleTime: 0,
  })
}
