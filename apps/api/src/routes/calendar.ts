import { Router } from 'express'
import { establishmentAddressSelect } from '../lib/address.js'
import { serviceNamesSelect } from '../lib/appointment-services.js'
import { buildIcs, isValidCalendarSignature } from '../lib/calendar.js'
import { HttpError } from '../lib/http-error.js'
import { prisma } from '../lib/prisma.js'

/**
 * .ics file of a booking ("Adicionar à agenda" > "Outras agendas").
 * Opened as a plain link (the phone's calendar can't send the login), so it's
 * protected by the signature in the address instead.
 */
export const calendarRouter = Router()

calendarRouter.get('/:id.ics', async (req, res) => {
  const { id } = req.params
  const sig = typeof req.query.sig === 'string' ? req.query.sig : ''
  if (!isValidCalendarSignature(id, sig)) throw new HttpError(404, 'Agendamento não encontrado')

  const appointment = await prisma.appointment.findUnique({
    where: { id },
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      status: true,
      services: serviceNamesSelect,
      professional: { select: { name: true } },
      establishment: { select: { name: true, ...establishmentAddressSelect } },
    },
  })
  if (!appointment) throw new HttpError(404, 'Agendamento não encontrado')
  if (appointment.status === 'CANCELLED') throw new HttpError(410, 'Este agendamento foi cancelado')

  res
    .set({
      'Content-Type': 'text/calendar; charset=utf-8',
      // "inline": on iPhone, the calendar opens right away with "Adicionar"
      'Content-Disposition': 'inline; filename="agendamento-kortaki.ics"',
      'Cache-Control': 'no-store',
    })
    .send(buildIcs({ ...appointment, serviceNames: appointment.services.map((row) => row.service.name) }))
})
