import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReviewView } from '../components/ReviewItem'
import { apiRequest } from '../lib/api'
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
    address: string | null
    city: string | null
    state: string | null
    zipCode: string | null
  }
  businessHours: BusinessDay[]
  services: PublicService[]
  professionals: PublicProfessional[]
  /** Average stars (null without reviews) and how many */
  rating: RatingSummary
  /** The 3 most recent reviews */
  latestReviews: PublicReview[]
  /** Active subscription plans */
  plans: PublicPlan[]
  /** false: online payment isn't set up ("Assinar" off) */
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
  serviceId: string
  /** null = "qualquer um" */
  professionalId: string | null
  date: string
}

export function useFreeTimes({ slug, serviceId, professionalId, date }: AvailabilityParams) {
  const query = new URLSearchParams({ serviceId, date })
  if (professionalId) query.set('professionalId', professionalId)

  return useQuery({
    queryKey: ['public', 'availability', slug, serviceId, professionalId, date],
    queryFn: () =>
      apiRequest<{ times: string[] }>(`/public/establishments/${encodeURIComponent(slug)}/availability?${query}`),
    staleTime: 15_000, // times change as other clients book
  })
}

export type BookedAppointment = {
  id: string
  startsAt: string
  endsAt: string
  priceCents: number
  service: { id: string; name: string; durationMinutes: number }
  professional: { id: string; name: string }
  /** .ics file for "Adicionar à agenda" */
  calendarPath: string
  /** Covered by the client's plan (nothing to pay at the place) */
  subscription: { plan: { name: string } } | null
}

export type BookingInput = {
  serviceId: string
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

/** Would the client's plan cover this booking? (only asked for a logged-in client) */
export function useCoverage(params: { serviceId: string; date: string; time: string }, enabled: boolean) {
  const request = useAuthedRequest()
  const query = new URLSearchParams(params)
  return useQuery({
    queryKey: ['client', 'coverage', params.serviceId, params.date, params.time],
    queryFn: () => request<{ coverage: { planName: string } | null }>(`/appointments/coverage?${query}`),
    enabled,
    staleTime: 0,
  })
}
