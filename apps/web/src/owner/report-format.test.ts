import { describe, expect, it } from 'vitest'
import { changeText, changeTone, niceMax, pointLabel, rangeLabel, shortMoney } from './report-format'

describe('textos do Resumo', () => {
  it('comparação com o período anterior', () => {
    expect(changeText(12, 'em relação à semana passada')).toBe('+12% em relação à semana passada')
    expect(changeText(-5, 'em relação a ontem')).toBe('−5% em relação a ontem')
    expect(changeText(0, 'em relação ao mês passado')).toBe('Sem mudança em relação ao mês passado')
    expect(changeText(null, 'em relação ao mês passado')).toBe('Sem dados no período anterior')
  })

  it('subir é bom no faturamento; em cancelamentos e faltas, cair é que é bom', () => {
    expect(changeTone(10)).toBe('good')
    expect(changeTone(-10)).toBe('bad')
    expect(changeTone(10, true)).toBe('bad')
    expect(changeTone(-10, true)).toBe('good')
    expect(changeTone(null)).toBe('neutral')
  })

  it('datas e valores', () => {
    expect(pointLabel('2026-12-16')).toBe('16/12')
    expect(pointLabel('2026-12')).toBe('dez/26')
    expect(rangeLabel('2026-12-01', '2026-12-31')).toBe('01/12/2026 a 31/12/2026')
    expect(rangeLabel('2026-12-16', '2026-12-16')).toBe('16/12/2026')
    expect(shortMoney(85000)).toBe('R$ 850')
    expect(shortMoney(123456)).toBe('R$ 1,2 mil')
    expect(niceMax(1234)).toBe(2000)
    expect(niceMax(0)).toBe(1)
  })
})
