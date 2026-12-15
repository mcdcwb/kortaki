import { describe, expect, it } from 'vitest'
import {
  addressErrors,
  addressSummary,
  emptyAddressForm,
  fullAddress,
  isAddressComplete,
  placeToAddressForm,
  toAddressForm,
} from './address'

const full = {
  zipCode: '80010-000',
  street: 'Rua Luiz Delfino',
  number: '123',
  complement: '',
  neighborhood: 'Centro',
  city: 'Curitiba',
  state: 'pr',
}

describe('regras do endereço', () => {
  it('vazio é permitido (o endereço é opcional)', () => {
    expect(addressErrors(emptyAddressForm)).toEqual({})
  })

  it('completo (sem complemento) passa', () => {
    expect(addressErrors(full)).toEqual({})
  })

  it('começou a preencher: os obrigatórios que faltam viram erro', () => {
    expect(addressErrors({ ...emptyAddressForm, zipCode: '80010-000', street: 'Rua X' })).toEqual({
      number: 'Informe o número',
      neighborhood: 'Informe o bairro',
      city: 'Informe a cidade',
      state: 'Informe o estado',
    })
    expect(Object.keys(addressErrors({ ...emptyAddressForm, complement: 'Fundos' }))).toHaveLength(6)
  })

  it('CEP incompleto e estado que não existe', () => {
    expect(addressErrors({ ...full, zipCode: '8001', state: 'XX' })).toEqual({
      zipCode: 'CEP inválido',
      state: 'Estado inválido. Use a sigla, ex.: PR',
    })
  })
})

describe('resumo e formulário', () => {
  const saved = { ...full, zipCode: '80010000', state: 'PR', complement: null }

  it('resumo de uma linha', () => {
    expect(addressSummary(saved)).toBe('Rua Luiz Delfino, 123 - Curitiba/PR')
  })

  it('endereço salvo vira o formulário com a máscara do CEP', () => {
    expect(toAddressForm(saved)).toMatchObject({ zipCode: '80010-000', complement: '' })
    expect(toAddressForm(null)).toEqual(emptyAddressForm)
  })
})

describe('endereço do estabelecimento', () => {
  const place = {
    zipCode: '80010000',
    street: 'Rua Luiz Delfino',
    number: '123',
    complement: 'Sala 2',
    neighborhood: 'Centro',
    city: 'Curitiba',
    state: 'PR',
  }

  it('a página pública monta o endereço a partir dos campos novos', () => {
    expect(fullAddress(place)).toBe('Rua Luiz Delfino, 123 - Sala 2, Centro, Curitiba - PR')
    expect(fullAddress({ ...place, complement: null })).toBe('Rua Luiz Delfino, 123, Centro, Curitiba - PR')
  })

  it('endereço antigo (texto inteiro na rua, sem número nem bairro) continua aparecendo', () => {
    const legacy = { ...place, street: 'Rua das Flores 100', number: null, complement: null, neighborhood: null }
    expect(fullAddress(legacy)).toBe('Rua das Flores 100, Curitiba - PR')
    expect(isAddressComplete(legacy)).toBe(false) // o dono vê "Complete o endereço"
    expect(isAddressComplete(place)).toBe(true)
  })

  it('sem endereço nenhum: nada para mostrar', () => {
    const none = { street: null, number: null, complement: null, neighborhood: null, city: null, state: null }
    expect(fullAddress(none)).toBe('')
  })

  it('para o estabelecimento os campos são obrigatórios mesmo vazios', () => {
    expect(Object.keys(addressErrors(emptyAddressForm, { required: true })).sort()).toEqual([
      'city',
      'neighborhood',
      'number',
      'state',
      'street',
      'zipCode',
    ])
    expect(addressErrors({ ...placeToAddressForm(place), number: '' }, { required: true })).toEqual({
      number: 'Informe o número',
    })
  })
})
