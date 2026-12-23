import express, { Router } from 'express'
import { handleConnectEvent } from '../lib/connect.js'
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

/**
 * Notices about the businesses' connected accounts (sign-up finished, account
 * restricted, account disconnected). They come from a separate event destination
 * in Stripe ("connected accounts" events), signed with STRIPE_CONNECT_WEBHOOK_SECRET.
 */
export const stripeConnectWebhookRouter = Router()

stripeConnectWebhookRouter.post('/', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
  let event
  try {
    event = readWebhookEvent(req.body as Buffer, req.header('stripe-signature'), true)
  } catch {
    res.status(400).json({ message: 'Assinatura inválida' })
    return
  }

  await handleConnectEvent(event)
  res.json({ received: true })
})
