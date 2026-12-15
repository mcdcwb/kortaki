import { cnpj, cpf } from 'cpf-cnpj-validator'
import { describe, expect, it } from 'vitest'
import { ApiError } from './api'
import { checkFields, formatCpf, formatTaxId, isValidCpf, isValidTaxId } from './documents'

describe('máscara do CPF', () => {
  it('aplica 000.000.000-00 enquanto digita e ignora o que não é número', () => {
    expect(formatCpf('123')).toBe('123')
    expect(formatCpf('1234')).toBe('123.4')
    expect(formatCpf('1234567')).toBe('123.456.7')
    expect(formatCpf('1234567890')).toBe('123.456.789-0')
    expect(formatCpf('123a456b789c09')).toBe('123.456.789-09')
    expect(formatCpf('123456789091234')).toBe('123.456.789-09') // no máximo 11 números
  })
})

describe('máscara do CPF ou CNPJ', () => {
  it('até 11 números é CPF; passando disso vira CNPJ', () => {
    expect(formatTaxId('12345678909')).toBe('123.456.789-09')
    expect(formatTaxId('112223330001')).toBe('11.222.333/0001')
    expect(formatTaxId('11222333000181')).toBe('11.222.333/0001-81')
    expect(formatTaxId('11.222.333/0001-8199')).toBe('11.222.333/0001-81')
  })

  it('CNPJ com letras (formato novo) já usa a máscara de CNPJ', () => {
    expect(formatTaxId('12abc345')).toBe('12.ABC.345')
    expect(formatTaxId('12ABC34501DE35')).toBe('12.ABC.345/01DE-35')
  })
})

describe('validação', () => {
  it('CPF', () => {
    const valid = cpf.generate()
    expect(isValidCpf(valid)).toBe(true)
    expect(isValidCpf(formatCpf(valid))).toBe(true)
    expect(isValidCpf('111.111.111-11')).toBe(false)
    expect(isValidCpf('123.456.789-0')).toBe(false)
    expect(isValidCpf('')).toBe(false)
  })

  it('CPF ou CNPJ, opcional', () => {
    expect(isValidTaxId('')).toBe(true)
    expect(isValidTaxId(formatTaxId(cpf.generate()))).toBe(true)
    expect(isValidTaxId(formatTaxId(cnpj.generate()))).toBe(true)
    expect(isValidTaxId('11.222.333/0001-81')).toBe(true)
    expect(isValidTaxId('11.222.333/0001-80')).toBe(false)
    expect(isValidTaxId('123.456')).toBe(false)
  })

  it('checkFields joga o erro de cada campo, como a API', () => {
    expect(() => checkFields({ cpf: false, phone: null })).not.toThrow()
    try {
      checkFields({ cpf: 'CPF inválido', phone: false })
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError)
      expect((error as ApiError).fieldErrors).toEqual({ cpf: 'CPF inválido' })
    }
  })
})
