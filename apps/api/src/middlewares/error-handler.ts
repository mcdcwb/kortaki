import type { ErrorRequestHandler } from 'express'
import { z } from 'zod'
import { HttpError } from '../lib/http-error.js'

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof z.ZodError) {
    // First message for each field, e.g. { email: "Email inválido" }
    const fieldErrors: Record<string, string> = {}
    for (const issue of error.issues) {
      const field = issue.path.join('.')
      fieldErrors[field] ??= issue.message
    }
    res.status(400).json({ message: 'Confira os dados informados', fieldErrors })
    return
  }

  if (error instanceof HttpError) {
    res.status(error.status).json({ message: error.message })
    return
  }

  // Body that is not valid JSON
  if (error?.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'Requisição inválida' })
    return
  }

  console.error(error)
  res.status(500).json({ message: 'Erro inesperado. Tente novamente.' })
}
