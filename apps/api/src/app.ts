import cors from 'cors'
import express from 'express'
import { env } from './env.js'
import { errorHandler } from './middlewares/error-handler.js'
import { appointmentsRouter } from './routes/appointments.js'
import { authRouter } from './routes/auth.js'
import { calendarRouter } from './routes/calendar.js'
import { demoRouter } from './routes/demo.js'
import { favoritesRouter } from './routes/favorites.js'
import { ownerRouter } from './routes/owner/index.js'
import { publicRouter } from './routes/public.js'
import { pushRouter } from './routes/push.js'
import { remindersRouter } from './routes/reminders.js'
import { reviewsRouter } from './routes/reviews.js'
import { stripeConnectWebhookRouter, stripeWebhookRouter } from './routes/stripe-webhook.js'
import { subscriptionsRouter } from './routes/subscriptions.js'

export const app = express()

app.use(cors({ origin: env.WEB_URL }))
// Before express.json(): Stripe's signature is checked over the raw body
app.use('/stripe/webhook', stripeWebhookRouter)
app.use('/stripe/connect-webhook', stripeConnectWebhookRouter)
app.use(express.json())

// Uploaded images (logo, cover). "nosniff" stops the browser from treating
// a file as anything other than its declared type.
app.use(
  '/uploads',
  express.static(env.UPLOADS_DIR, {
    index: false,
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  }),
)

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

app.use('/auth', authRouter)
app.use('/owner', ownerRouter)
app.use('/public', publicRouter)
app.use('/appointments', appointmentsRouter)
app.use('/favorites', favoritesRouter)
app.use('/push', pushRouter)
app.use('/reminders', remindersRouter)
app.use('/calendar', calendarRouter)
app.use('/reviews', reviewsRouter)
app.use('/subscriptions', subscriptionsRouter)
app.use('/demo', demoRouter)

app.use((_req, res) => {
  res.status(404).json({ message: 'Rota não encontrada' })
})

app.use(errorHandler)
