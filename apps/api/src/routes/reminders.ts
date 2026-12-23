import { timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import { env } from '../env.js'
import { HttpError } from '../lib/http-error.js'
import { sendDueReminders } from '../lib/reminders.js'

/**
 * Called every 5 minutes by cron-job.org (and by hand by the "Lembretes" GitHub
 * Action). Protected by CRON_SECRET: header "Authorization: Bearer <CRON_SECRET>".
 */
export const remindersRouter = Router()

function sameSecret(received: string, expected: string): boolean {
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

remindersRouter.post('/send', async (req, res) => {
  if (!env.CRON_SECRET) throw new HttpError(503, 'Lembretes desligados: falta configurar o CRON_SECRET')

  const header = req.headers.authorization ?? ''
  const received = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
  if (!sameSecret(received, env.CRON_SECRET)) throw new HttpError(401, 'Senha inválida')

  res.json(await sendDueReminders())
})
