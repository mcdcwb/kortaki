import { describe, expect, it } from 'vitest'
import { placeLabels, type Box } from './labels'

const box = (left: number, top: number, width = 100, height = 30): Box => ({ left, top, right: left + width, bottom: top + height })
/** The pin under a label at (left, top): 28 x 28, centered, 4 px below */
const pinUnder = (label: Box): Box => box((label.left + label.right) / 2 - 14, label.bottom + 4, 28, 28)
const place = (labels: Box[], extraPins: Box[] = [], area?: Box) =>
  placeLabels(labels, [...labels.map(pinUnder), ...extraPins], area)

describe('etiquetas do mapa', () => {
  it('etiquetas longe umas das outras: todas em cima do pino', () => {
    expect(place([box(0, 0), box(200, 0), box(0, 200)])).toEqual(['above', 'above', 'above'])
  })

  it('a de maior prioridade fica em cima; a outra tenta embaixo do pino dela', () => {
    // A segunda encosta na primeira em cima, mas cabe embaixo do próprio pino
    expect(place([box(0, 0), box(50, 10)])).toEqual(['above', 'below'])
  })

  it('sem lugar nem em cima nem embaixo: esconde até ter espaço', () => {
    // Três etiquetas no mesmo ponto: a terceira não cabe em lugar nenhum
    expect(place([box(0, 100), box(0, 100), box(0, 100)])).toEqual(['above', 'below', null])
  })

  it('não fica por cima de outro pino', () => {
    const label = box(0, 100)
    const otherPins = [box(40, 110, 28, 28), box(40, 170, 28, 28)] // um em cima e um embaixo
    expect(place([label], otherPins)).toEqual([null])
    expect(place([label], [box(300, 300, 28, 28)])).toEqual(['above'])
  })

  it('não passa da borda do mapa', () => {
    const area = { left: 0, top: 0, right: 390, bottom: 400 }
    expect(place([box(-20, 50), box(100, 50), box(250, -10)], [], area)).toEqual([null, 'above', 'below'])
  })
})
