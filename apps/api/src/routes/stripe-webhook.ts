import express, { Router } from 'express'
import { readWebhookEvent } from '../lib/stripe.js'
import { handleStripeEvent } from '../lib/subscription-sync.js'

/**
 * Notices from Stripe (payment done, charge failed, subscription cancelled...).
 * This is what decides whether a plan is paid, not the screen the client
 * returns to. Stripe signs each notice: anything without a valid signature is refused.
 * If the API is asleep or fails, Stripe tries again later by itself.
 */
export const stripeWebhookRouter = Router()

// The signature is checked over the exact bytes sent, so this route reads the raw body
stripeWebhookRouter.post('/', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
  let event
  try {
    event = readWebhookEvent(req.body as Buffer, req.header('stripe-signature'))
  } catch {
    res.status(400).json({ message: 'Assinatura inválida' })
    return
  }

  await handleStripeEvent(event)
  res.json({ received: true })
})
