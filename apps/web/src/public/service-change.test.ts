import { describe, expect, it } from 'vitest'
import type { PublicProfessional, PublicService } from './api'
import { planServiceChange, professionalsForAll } from './service-change'

// Na ordem da lista do estabelecimento (por nome): Barba, Corte, Escova, Sobrancelha.
// Barba: só o Zé. Corte: Zé e Ana. Escova: só a Bia. Sobrancelha: Ana e Bia.
const service = (id: string, name: string, professionalIds: string[]): PublicService => ({
  id,
  name,
  description: null,
  priceCents: 3000,
  durationMinutes: 30,
  cleanupMinutes: 5,
  professionalIds,
})

const services = [
  service('barba', 'Barba', ['ze']),
  service('corte', 'Corte', ['ze', 'ana']),
  service('escova', 'Escova', ['bia']),
  service('sobrancelha', 'Sobrancelha', ['ana', 'bia']),
]
const professionals: PublicProfessional[] = [
  { id: 'ze', name: 'Zé', avatarUrl: null },
  { id: 'ana', name: 'Ana', avatarUrl: null },
  { id: 'bia', name: 'Bia', avatarUrl: null },
]

const change = (currentIds: string[], pickedIds: string[], professionalId: string | null) =>
  planServiceChange({ services, professionals, currentIds, pickedIds, professionalId })

describe('professionalsForAll', () => {
  it('só quem faz todos os serviços', () => {
    expect(professionalsForAll([services[1], services[3]])).toEqual(['ana'])
    expect(professionalsForAll([services[0], services[2]])).toEqual([])
    expect(professionalsForAll([])).toEqual([])
  })
})

describe('planServiceChange (Adicionar outro serviço na confirmação)', () => {
  it('mesmos serviços, em qualquer ordem: nada muda', () => {
    expect(change(['barba', 'corte'], ['corte', 'barba'], 'ze')).toEqual({ kind: 'same' })
  })

  it('profissional ainda faz tudo: confere o horário, com os serviços na ordem da lista', () => {
    expect(change(['corte'], ['corte', 'barba'], 'ze')).toEqual({ kind: 'keep', serviceIds: ['barba', 'corte'] })
  })

  it('"qualquer um" continua valendo se alguém faz tudo', () => {
    expect(change(['corte'], ['corte', 'sobrancelha'], null)).toEqual({ kind: 'keep', serviceIds: ['corte', 'sobrancelha'] })
  })

  it('desmarcar um serviço também vale', () => {
    expect(change(['barba', 'corte'], ['corte'], 'ze')).toEqual({ kind: 'keep', serviceIds: ['corte'] })
  })

  it('ninguém faz todos juntos: fica na lista', () => {
    expect(change(['barba'], ['barba', 'escova'], 'ze')).toEqual({ kind: 'nobody' })
    expect(change(['barba'], ['barba', 'escova'], null)).toEqual({ kind: 'nobody' })
  })

  it('profissional não faz o serviço novo: escolher outro profissional', () => {
    // Corte + Sobrancelha: só a Ana faz os dois; o Zé não faz Sobrancelha
    expect(change(['corte'], ['corte', 'sobrancelha'], 'ze')).toEqual({
      kind: 'professional-out',
      serviceIds: ['corte', 'sobrancelha'],
      notice: 'Zé não faz Sobrancelha. Só Ana faz todos esses serviços: escolha um horário.',
    })
  })

  it('mais de um pode atender: pede para escolher outro', () => {
    // Só Sobrancelha (trocando Barba): Ana e Bia fazem; o Zé não
    expect(change(['barba'], ['sobrancelha'], 'ze')).toEqual({
      kind: 'professional-out',
      serviceIds: ['sobrancelha'],
      notice: 'Zé não faz Sobrancelha. Escolha outro profissional.',
    })
  })

  it('nunca passa de 4 serviços', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map((id) => service(id, id.toUpperCase(), ['ze']))
    const result = planServiceChange({
      services: many,
      professionals,
      currentIds: ['a'],
      pickedIds: ['e', 'd', 'c', 'b', 'a'],
      professionalId: 'ze',
    })
    expect(result).toEqual({ kind: 'keep', serviceIds: ['a', 'b', 'c', 'd'] })
  })
})
