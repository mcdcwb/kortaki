import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/auth-context'
import { ApiError, apiRequest } from '../lib/api'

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
  establishment: {
    name: string
    slug: string
    description: string | null
    logoUrl: string | null
    coverUrl: string | null
    phone: string | null
    address: string | null
    city: string | null
    state: string | null
    zipCode: string | null
  }
  businessHours: BusinessDay[]
  services: PublicService[]
  professionals: PublicProfessional[]
  /** Days open for booking, e.g. "2026-12-07" to "2027-01-05" */
  bookingWindow: { firstDay: string; lastDay: string }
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
}

export type BookingInput = {
  serviceId: string
  professionalId: string | null
  date: string
  time: string
}

export function useBookAppointment() {
  const { token, logout } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (data: BookingInput) => {
      try {
        return await apiRequest<{ appointment: BookedAppointment }>('/appointments', {
          method: 'POST',
          body: data,
          token,
        })
      } catch (error) {
        // Login expired: the confirm button turns into "Entrar para confirmar"
        if (error instanceof ApiError && error.status === 401) logout({ expired: true })
        throw error
      }
    },
    // Booked or not (time taken), the free times have changed
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['public', 'availability'] }),
  })
}
