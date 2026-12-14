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
  professional: { id: string; name: string; avatarUrl: string | null }
  establishment: {
    name: string
    slug: string
    logoUrl: string | null
    address: string | null
    city: string | null
    state: string | null
    timezone: string
  }
  /** .ics file for "Adicionar à agenda" (only on upcoming bookings) */
  calendarPath?: string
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
