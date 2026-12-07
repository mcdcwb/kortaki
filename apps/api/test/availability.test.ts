import { describe, expect, it } from 'vitest'
import { findFreeSlots, type AvailabilityInput, type DayHours } from '../src/lib/availability.js'
import { addDays, isValidDate, nowInZone, weekdayOf, zonedToUtc } from '../src/lib/timezone.js'

// Cálculo puro, sem banco: só entra horário, duração e agendamentos.

const nineToSix: DayHours = { opensAt: '09:00', closesAt: '18:00', breakStartsAt: null, breakEndsAt: null }
const withLunch: DayHours = { ...nineToSix, breakStartsAt: '12:00', breakEndsAt: '13:00' }

/** "10:30" -> 630 */
const m = (time: string) => {
  const [h, min] = time.split(':').map(Number)
  return h * 60 + min
}
const busy = (start: string, end: string) => ({ start: m(start), end: m(end) })

const ze = (...busyList: { start: number; end: number }[]) => ({ id: 'ze', busy: busyList })

function times(input: Partial<AvailabilityInput>) {
  return findFreeSlots({ hours: nineToSix, durationMinutes: 30, professionals: [ze()], ...input }).map((s) => s.time)
}

describe('horários livres', () => {
  it('dia livre: de 15 em 15 minutos, da abertura até o último que cabe', () => {
    const result = times({})
    expect(result[0]).toBe('09:00')
    expect(result[1]).toBe('09:15')
    expect(result.at(-1)).toBe('17:30') // 17:30 + 30 min = 18:00, exatamente no fechamento
    expect(result).toHaveLength(35)
  })

  it('serviço que não cabe antes de fechar não aparece', () => {
    const result = times({ durationMinutes: 50 })
    expect(result.at(-1)).toBe('17:00') // 17:00 + 50 = 17:50 cabe
    expect(result).not.toContain('17:15') // 17:15 + 50 = 18:05 passa do fechamento
  })

  it('serviço maior que o dia inteiro: nenhum horário', () => {
    expect(times({ hours: { ...nineToSix, closesAt: '10:00' }, durationMinutes: 90 })).toEqual([])
  })

  it('não encosta no intervalo do almoço', () => {
    const result = times({ hours: withLunch, durationMinutes: 45 })
    expect(result).toContain('11:15') // 11:15–12:00 termina bem no começo do almoço
    expect(result).not.toContain('11:30') // 11:30–12:15 invade o almoço
    expect(result).not.toContain('12:00')
    expect(result).not.toContain('12:45')
    expect(result).toContain('13:00') // começa quando o almoço acaba
  })

  it('pula o horário de um agendamento já marcado', () => {
    const result = times({ professionals: [ze(busy('10:00', '11:00'))] })
    expect(result).toContain('09:30') // 09:30–10:00 termina quando o agendamento começa
    expect(result).not.toContain('09:45') // 09:45–10:15 bate no agendamento
    expect(result).not.toContain('10:00')
    expect(result).not.toContain('10:45')
    expect(result).toContain('11:00')
  })

  it('agendamentos colados podem coexistir (10:00–10:30 e 10:30–11:00)', () => {
    const result = times({ professionals: [ze(busy('10:00', '10:30'), busy('11:00', '11:30'))] })
    expect(result).toContain('10:30') // cabe exatamente entre os dois
    expect(result).not.toContain('10:15')
    expect(result).not.toContain('10:45')
  })

  it('hoje: esconde os horários que já passaram', () => {
    const result = times({ notBefore: m('14:01') }) // agora são 14:00 e alguns segundos
    expect(result[0]).toBe('14:15')
    expect(result).not.toContain('14:00')
  })

  it('dia fechado: nenhum horário', () => {
    expect(times({ hours: null })).toEqual([])
  })

  it('ninguém faz o serviço: nenhum horário', () => {
    expect(times({ professionals: [] })).toEqual([])
  })

  it('"qualquer um": aparece se pelo menos um estiver livre, e diz quem', () => {
    const slots = findFreeSlots({
      hours: nineToSix,
      durationMinutes: 30,
      professionals: [
        { id: 'ze', busy: [busy('10:00', '11:00')] },
        { id: 'ana', busy: [busy('10:30', '11:30')] },
      ],
    })
    const at = (time: string) => slots.find((s) => s.time === time)?.professionalIds

    expect(at('09:00')).toEqual(['ze', 'ana'])
    expect(at('10:00')).toEqual(['ana']) // Zé ocupado, Ana livre até 10:30
    expect(at('10:30')).toBeUndefined() // os dois ocupados
    expect(at('11:00')).toEqual(['ze']) // Zé livre de novo, Ana ainda ocupada
    expect(at('11:30')).toEqual(['ze', 'ana'])
  })
})

describe('datas no fuso do estabelecimento', () => {
  const sp = 'America/Sao_Paulo'

  it('converte horário de São Paulo para UTC (3 horas a mais)', () => {
    expect(zonedToUtc('2026-12-10', '09:30', sp).toISOString()).toBe('2026-12-10T12:30:00.000Z')
    expect(zonedToUtc('2026-12-10', '22:00', sp).toISOString()).toBe('2026-12-11T01:00:00.000Z')
  })

  it('"hoje" é o dia em São Paulo, não no servidor', () => {
    // 01:30 UTC de 11/12 ainda é 22:30 de 10/12 em São Paulo
    expect(nowInZone(new Date('2026-12-11T01:30:00Z'), sp)).toEqual({ date: '2026-12-10', minutes: m('22:30') })
  })

  it('conta dias, dia da semana e valida datas', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(weekdayOf('2026-12-07')).toBe(1) // segunda-feira
    expect(isValidDate('2026-02-28')).toBe(true)
    expect(isValidDate('2026-02-30')).toBe(false)
    expect(isValidDate('10/12/2026')).toBe(false)
  })
})
