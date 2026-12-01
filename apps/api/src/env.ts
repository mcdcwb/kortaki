import 'dotenv/config'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().default(3333),
  WEB_URL: z.string().default('http://localhost:5173'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET precisa ter pelo menos 32 caracteres'),
  /** Address where the API is reachable. Used to build image links. */
  API_PUBLIC_URL: z.string().default('http://localhost:3333'),
  /** Folder where uploaded images are saved (apps/api/uploads by default). */
  UPLOADS_DIR: z.string().default(fileURLToPath(new URL('../uploads', import.meta.url))),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Variáveis de ambiente inválidas:', z.flattenError(parsed.error).fieldErrors)
  process.exit(1)
}

export const env = parsed.data
