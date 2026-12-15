import type { ErrorRequestHandler } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { redactDocuments } from '../lib/documents.js'
import { HttpError } from '../lib/http-error.js'
import { MAX_IMAGE_SIZE_MB } from '../lib/storage.js'

/**
 * What goes to the log, without personal data (CPF/CNPJ, address...).
 * Database errors can repeat the data that was being saved, so for them only
 * the kind of error and where it happened are logged.
 */
export function safeLogText(error: unknown): string {
  if (error instanceof Error && error.name.startsWith('PrismaClient')) {
    const { code, meta } = error as { code?: string; meta?: { modelName?: string } }
    const where = error.stack?.split('\n').find((line) => line.includes('/src/') || line.includes('\\src\\'))
    return [error.name, code, meta?.modelName, where?.trim()].filter(Boolean).join(' · ')
  }
  return redactDocuments(error instanceof Error ? (error.stack ?? error.message) : String(error))
}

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
    res.status(error.status).json({ message: error.message, fieldErrors: error.fieldErrors })
    return
  }

  if (error instanceof multer.MulterError) {
    const message =
      error.code === 'LIMIT_FILE_SIZE'
        ? `A imagem pode ter no máximo ${MAX_IMAGE_SIZE_MB} MB`
        : 'Não foi possível enviar a imagem'
    res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ message })
    return
  }

  // Body that is not valid JSON
  if (error?.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'Requisição inválida' })
    return
  }

  console.error(safeLogText(error))
  res.status(500).json({ message: 'Erro inesperado. Tente novamente.' })
}
