import { joinServiceNames, MAX_SERVICES_PER_BOOKING } from '../lib/services'
import type { PublicProfessional, PublicService } from './api'

// "+ Adicionar outro serviço" on the confirmation: what happens after the
// client changes the services of a booking that already has professional,
// day and time.

/** Who does ALL the chosen services. */
export function professionalsForAll(services: Pick<PublicService, 'professionalIds'>[]): string[] {
  if (services.length === 0) return []
  return services.reduce((ids, s) => ids.filter((id) => s.professionalIds.includes(id)), services[0].professionalIds)
}

export const NOBODY_DOES_ALL = 'Nenhum profissional faz todos esses serviços juntos. Tire algum serviço.'
export const TIME_NO_LONGER_FITS = 'Esse horário não comporta mais o tempo total. Escolha outro horário.'
/** The chosen time was booked by someone else or has passed (e.g. while the client was logging in). */
export const TIME_TAKEN = 'Esse horário não está mais disponível. Escolha outro horário.'

export type ServiceChange =
  /** Same services as before: back to the confirmation, nothing to do */
  | { kind: 'same' }
  /** Nobody does all of them together: stay on the list */
  | { kind: 'nobody' }
  /** The chosen professional doesn't do some of them: choose another one */
  | { kind: 'professional-out'; serviceIds: string[]; notice: string }
  /** The professional still works: check if the time still fits */
  | { kind: 'keep'; serviceIds: string[] }

type ChangeInput = {
  /** All the business's services, in its list order */
  services: PublicService[]
  professionals: PublicProfessional[]
  /** Services chosen before */
  currentIds: string[]
  /** Services checked now (any order) */
  pickedIds: string[]
  /** null = "qualquer um" */
  professionalId: string | null
}

export function planServiceChange({ services, professionals, currentIds, pickedIds, professionalId }: ChangeInput): ServiceChange {
  const picked = new Set(pickedIds)
  const chosen = services.filter((s) => picked.has(s.id)).slice(0, MAX_SERVICES_PER_BOOKING)
  const serviceIds = chosen.map((s) => s.id)

  if (serviceIds.length === currentIds.length && serviceIds.every((id) => currentIds.includes(id))) {
    return { kind: 'same' }
  }

  const eligible = professionalsForAll(chosen)
  if (eligible.length === 0) return { kind: 'nobody' }

  if (professionalId !== null && !eligible.includes(professionalId)) {
    const nameOf = (id: string) => professionals.find((p) => p.id === id)?.name ?? 'O profissional escolhido'
    const missing = joinServiceNames(chosen.filter((s) => !s.professionalIds.includes(professionalId)).map((s) => s.name))
    // Only one person does them all: the flow skips the choice and goes to the time
    const next =
      eligible.length === 1
        ? `Só ${nameOf(eligible[0])} faz ${serviceIds.length === 1 ? 'esse serviço' : 'todos esses serviços'}: escolha um horário.`
        : 'Escolha outro profissional.'
    return { kind: 'professional-out', serviceIds, notice: `${nameOf(professionalId)} não faz ${missing}. ${next}` }
  }

  return { kind: 'keep', serviceIds }
}
