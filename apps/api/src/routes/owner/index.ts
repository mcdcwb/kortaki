import { Router } from 'express'
import { requireAuth, requireRole } from '../../middlewares/auth.js'
import { loadOwnerEstablishment } from '../../middlewares/owner.js'
import { ownerAppointmentsRouter } from './appointments.js'
import { ownerAvailabilityRouter, ownerClientsRouter } from './new-booking.js'
import { businessHoursRouter } from './business-hours.js'
import { establishmentRouter } from './establishment.js'
import { paymentsAccountRouter } from './payments-account.js'
import { plansRouter } from './plans.js'
import { professionalsRouter } from './professionals.js'
import { ownerReportsRouter } from './reports.js'
import { ownerReviewsRouter } from './reviews.js'
import { servicesRouter } from './services.js'

/**
 * Routes for the business owner's dashboard. Only OWNER users get in, and
 * every route works only with the owner's own establishment.
 */
export const ownerRouter = Router()

ownerRouter.use(requireAuth, requireRole('OWNER'), loadOwnerEstablishment)

ownerRouter.use('/establishment', establishmentRouter)
ownerRouter.use('/services', servicesRouter)
ownerRouter.use('/professionals', professionalsRouter)
ownerRouter.use('/business-hours', businessHoursRouter)
ownerRouter.use('/appointments', ownerAppointmentsRouter)
ownerRouter.use('/reviews', ownerReviewsRouter)
ownerRouter.use('/plans', plansRouter)
ownerRouter.use('/payments-account', paymentsAccountRouter)
ownerRouter.use('/reports', ownerReportsRouter)
ownerRouter.use('/clients', ownerClientsRouter)
ownerRouter.use('/availability', ownerAvailabilityRouter)
