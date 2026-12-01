import cors from 'cors'
import express from 'express'
import { env } from './env.js'
import { errorHandler } from './middlewares/error-handler.js'
import { authRouter } from './routes/auth.js'
import { ownerRouter } from './routes/owner/index.js'

export const app = express()

app.use(cors({ origin: env.WEB_URL }))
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

app.use((_req, res) => {
  res.status(404).json({ message: 'Rota não encontrada' })
})

app.use(errorHandler)
