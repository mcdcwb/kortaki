import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useAuth } from '../auth/auth-context'
import { ApiError, apiRequest, type RequestOptions } from '../lib/api'

// ─── Types ───────────────────────────────────────────────

export type Establishment = {
  id: string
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

/** How much the owner has already set up (for the "first steps" list). */
export type Setup = {
  services: number
  professionals: number
  businessHours: number
}

export type EstablishmentUpdate = Partial<Omit<Establishment, 'id' | 'logoUrl' | 'coverUrl'>>

export type BusinessDay = {
  weekday: number // 0 = Sunday ... 6 = Saturday
  open: boolean
  opensAt: string | null
  closesAt: string | null
  breakStartsAt: string | null
  breakEndsAt: string | null
}

export type ImageKind = 'logo' | 'cover'

// ─── Request helper ──────────────────────────────────────

/** Calls the API as the logged-in owner. An expired login sends them to the login screen. */
export function useOwnerRequest() {
  const { token, logout } = useAuth()

  return useCallback(
    async <T>(path: string, options: Omit<RequestOptions, 'token'> = {}) => {
      try {
        return await apiRequest<T>(path, { ...options, token })
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) logout({ expired: true })
        throw error
      }
    },
    [token, logout],
  )
}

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
      request<{ establishment: Establishment }>('/owner/establishment', { method: 'PATCH', body: data }),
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
