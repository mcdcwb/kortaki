import { describe, expect, it } from 'vitest'
import { planLabel } from '../lib/services'
import { cardActions, dayKind, splitAgenda, summaryBoxes, totalOf } from './agenda-sections'
import type { OwnerAppointment } from './queries'

const NOW = new Date('2026-12-07T15:00:00Z') // 12:00 em São Paulo

let id = 0
function appt(startsAt: string, endsAt: string, status: OwnerAppointment['status'], price = 5000, planName: string | null = null) {
  return {
    id: String(++id),
    startsAt,
    endsAt,
    status,
    bookedByOwner: false,
    client: { name: 'Cliente', phone: null },
    services: [{ id: 's', name: 'Corte', priceCents: price, planName }],
    priceCents: price,
    payAtPlaceCents: planName ? 0 : price,
    professional: { id: 'p', name: 'Zé', avatarUrl: null },
  } satisfies OwnerAppointment
}

describe('agenda do dia separada por seções', () => {
  it('separa a seguir, atendidos, faltas e cancelados', () => {
    const done = appt('2026-12-07T12:00:00Z', '2026-12-07T12:30:00Z', 'COMPLETED')
    const endedNotMarked = appt('2026-12-07T13:00:00Z', '2026-12-07T13:30:00Z', 'CONFIRMED')
    const now = appt('2026-12-07T14:45:00Z', '2026-12-07T15:15:00Z', 'CONFIRMED') // acontecendo agora
    const later = appt('2026-12-07T18:00:00Z', '2026-12-07T18:30:00Z', 'PENDING')
    const noShow = appt('2026-12-07T13:30:00Z', '2026-12-07T14:00:00Z', 'NO_SHOW')
    const cancelled = appt('2026-12-07T19:00:00Z', '2026-12-07T19:30:00Z', 'CANCELLED')
    // Concluído antes de terminar (o dono marcou cedo): já é atendido
    const markedEarly = appt('2026-12-07T14:50:00Z', '2026-12-07T15:20:00Z', 'COMPLETED')

    const s = splitAgenda([done, endedNotMarked, noShow, now, markedEarly, later, cancelled], NOW)
    expect(s.upcoming).toEqual([now, later])
    expect(s.attended).toEqual([done, endedNotMarked, markedEarly])
    expect(s.noShows).toEqual([noShow])
    expect(s.cancelled).toEqual([cancelled])
  })

  it('soma o valor pago no local e conta quantos foram pelo plano', () => {
    const list = [
      appt('2026-12-07T12:00:00Z', '2026-12-07T12:30:00Z', 'COMPLETED', 7000),
      appt('2026-12-07T13:00:00Z', '2026-12-07T13:30:00Z', 'COMPLETED', 7000, 'Plano Prata'),
    ]
    expect(totalOf(list)).toEqual({ count: 2, cents: 7000, byPlan: 1 })
    expect(totalOf([])).toEqual({ count: 0, cents: 0, byPlan: 0 })
  })

  it('dias passados e futuros mostram só o que faz sentido', () => {
    expect(dayKind('2026-12-06', '2026-12-07')).toBe('past')
    expect(dayKind('2026-12-07', '2026-12-07')).toBe('today')
    expect(dayKind('2026-12-08', '2026-12-07')).toBe('future')
    expect(summaryBoxes('past')).toEqual(['attended', 'missed'])
    expect(summaryBoxes('today')).toEqual(['attended', 'upcoming', 'missed'])
    expect(summaryBoxes('future')).toEqual(['upcoming', 'missed'])
  })
})

describe('nome do plano', () => {
  it('não repete "Plano"', () => {
    expect(planLabel('Prata')).toBe('Plano Prata')
    expect(planLabel('Plano Prata')).toBe('Plano Prata')
    expect(planLabel('plano corte e barba')).toBe('plano corte e barba')
    expect(planLabel('Planos e Cia')).toBe('Plano Planos e Cia') // "Planos" não é "Plano"
  })
})

describe('menu do card', () => {
  const at = (status: OwnerAppointment['status'], startsAt: string, endsAt: string, phone: string | null = '41999990000') => ({
    status,
    startsAt,
    endsAt,
    client: { name: 'Cliente', phone },
  })
  const past = ['2026-12-07T12:00:00Z', '2026-12-07T12:30:00Z'] as const
  const future = ['2026-12-07T18:00:00Z', '2026-12-07T18:30:00Z'] as const
  const nowOn = ['2026-12-07T14:45:00Z', '2026-12-07T15:15:00Z'] as const

  it('já passou: concluído ou não compareceu (só o que não é o status atual)', () => {
    expect(cardActions(at('CONFIRMED', ...past), NOW)).toEqual(['complete', 'no-show', 'whatsapp'])
    expect(cardActions(at('COMPLETED', ...past), NOW)).toEqual(['no-show', 'whatsapp'])
    expect(cardActions(at('NO_SHOW', ...past), NOW)).toEqual(['complete', 'whatsapp'])
  })

  it('ainda não aconteceu: cancelar; acontecendo agora: as duas coisas', () => {
    expect(cardActions(at('CONFIRMED', ...future), NOW)).toEqual(['cancel', 'whatsapp'])
    expect(cardActions(at('PENDING', ...nowOn), NOW)).toEqual(['complete', 'no-show', 'cancel', 'whatsapp'])
  })

  it('cancelado só tem WhatsApp; sem celular, nada de WhatsApp', () => {
    expect(cardActions(at('CANCELLED', ...future), NOW)).toEqual(['whatsapp'])
    expect(cardActions(at('CANCELLED', ...past, null), NOW)).toEqual([])
    expect(cardActions(at('CONFIRMED', ...future, null), NOW)).toEqual(['cancel'])
  })
})
