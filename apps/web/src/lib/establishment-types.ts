// Type of business (search filter). Same values as the API.

export const ESTABLISHMENT_TYPES = ['BARBERSHOP', 'HAIRDRESSER', 'BEAUTY_SALON', 'NAIL_SALON'] as const
export type EstablishmentType = (typeof ESTABLISHMENT_TYPES)[number]

export const ESTABLISHMENT_TYPE_LABEL: Record<EstablishmentType, string> = {
  BARBERSHOP: 'Barbearia',
  HAIRDRESSER: 'Cabeleireiro(a)',
  BEAUTY_SALON: 'Salão de beleza',
  NAIL_SALON: 'Manicure/Pedicure',
}
