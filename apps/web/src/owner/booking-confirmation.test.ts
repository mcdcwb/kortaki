import { describe, expect, it } from 'vitest'
import { confirmationMessage, whatsappConfirmationLink } from './booking-confirmation'

describe('confirmação no WhatsApp do agendamento feito pelo dono', () => {
  const message = confirmationMessage({
    clientName: 'João da Silva',
    establishmentName: 'Barbearia do Zé',
    startsAt: '2026-12-08T13:00:00.000Z', // 10:00 em São Paulo
    timezone: 'America/Sao_Paulo',
    serviceNames: ['Barba', 'Corte'],
    professionalName: 'Zé',
    address: {
      street: 'Rua X',
      number: '100',
      complement: null,
      neighborhood: 'Centro',
      city: 'Curitiba',
      state: 'PR',
    },
  })

  it('tem estabelecimento, dia, horário, serviços, profissional e endereço', () => {
    expect(message).toContain('Olá, João! Seu horário em Barbearia do Zé está confirmado.')
    expect(message).toMatch(/Terça-feira, 8 de dezembro, às 10:00/i)
    expect(message).toContain('Barba e Corte')
    expect(message).toContain('Com Zé')
    expect(message).toContain('Rua X, 100, Centro, Curitiba - PR')
  })

  it('abre o WhatsApp do celular do cliente com a mensagem pronta', () => {
    const link = whatsappConfirmationLink('(41) 99876-5432', message)
    expect(link.startsWith('https://wa.me/5541998765432?text=')).toBe(true)
    expect(decodeURIComponent(link.split('text=')[1])).toBe(message)
  })
})
