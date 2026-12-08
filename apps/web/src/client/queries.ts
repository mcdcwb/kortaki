import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/auth-context'
import type { User } from '../auth/types'
import { useAuthedRequest } from '../lib/use-authed-request'

export type AppointmentStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW'

export type ClientAppointment = {
  id: string
  startsAt: string
  endsAt: string
  status: AppointmentStatus
  priceCents: number
  service: { id: string; name: string; durationMinutes: number }
  professional: { id: string; name: string }
  establishment: {
    name: string
    slug: string
    logoUrl: string | null
    address: string | null
    city: string | null
    state: string | null
    timezone: string
  }
}

export type RecentEstablishment = {
  name: string
  slug: string
  logoUrl: string | null
  city: string | null
  state: string | null
  lastBookedAt: string
}

const appointmentsKey = ['client', 'appointments']
const recentKey = ['client', 'recent-establishments']

export function useMyAppointments() {
  const request = useAuthedRequest()
  return useQuery({
    queryKey: appointmentsKey,
    queryFn: () => request<{ upcoming: ClientAppointment[]; past: ClientAppointment[] }>('/appointments'),
    staleTime: 0, // always fresh when opening the screen
  })
}

export function useRecentEstablishments() {
  const request = useAuthedRequest()
  return useQuery({
    queryKey: recentKey,
    queryFn: () => request<{ establishments: RecentEstablishment[] }>('/appointments/recent-establishments'),
  })
}

export function useCancelAppointment() {
  const request = useAuthedRequest()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: string) => request(`/appointments/${id}/cancel`, { method: 'POST' }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: appointmentsKey })
      queryClient.invalidateQueries({ queryKey: ['public', 'availability'] }) // the time is free again
    },
  })
}

export function useUpdateProfile() {
  const request = useAuthedRequest()
  const { updateUser } = useAuth()

  return useMutation({
    mutationFn: (data: { name: string; phone: string }) =>
      request<{ user: User }>('/auth/me', { method: 'PATCH', body: data }),
    onSuccess: ({ user }) => updateUser(user),
  })
}
