import 'dotenv/config'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.string().min(1),
    PORT: z.coerce.number().default(3333),
    /**
     * Address(es) of the front allowed to call the API (CORS).
     * More than one: separate with commas ("https://kortaki.vercel.app,https://kortaki.com").
     */
    WEB_URL: z
      .string()
      .default('http://localhost:5173')
      .transform((value) =>
        value
          .split(',')
          .map((url) => url.trim().replace(/\/+$/, '')) // "https://x.app/" -> "https://x.app"
          .filter(Boolean),
      ),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET precisa ter pelo menos 32 caracteres'),
    /** Address where the API is reachable. Used to build links of images saved locally. */
    API_PUBLIC_URL: z.string().default('http://localhost:3333'),
    /** Folder where uploaded images are saved (apps/api/uploads by default). */
    UPLOADS_DIR: z.string().default(fileURLToPath(new URL('../uploads', import.meta.url))),
    /**
     * cloudinary://<api_key>:<api_secret>@<cloud_name> (Cloudinary dashboard).
     * Set: images go to Cloudinary. Empty: images stay in UPLOADS_DIR (on your computer).
     */
    CLOUDINARY_URL: z
      .string()
      .optional()
      .transform((value) => value?.trim() || undefined)
      .refine(
        (value) => value === undefined || /^cloudinary:\/\/[^:]+:[^@]+@.+$/.test(value),
        'CLOUDINARY_URL deve ter o formato cloudinary://<api_key>:<api_secret>@<cloud_name>',
      ),
  })
  .superRefine((env, ctx) => {
    // In production, fail on start instead of running with a broken setup
    if (env.NODE_ENV !== 'production') return

    if (!env.CLOUDINARY_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['CLOUDINARY_URL'],
        message: 'Obrigatório em produção (no Render a pasta local é apagada a cada deploy)',
      })
    }
    if (/troque|exemplo|example|changeme/i.test(env.JWT_SECRET)) {
      ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'Use um valor aleatório em produção' })
    }
    if (env.WEB_URL.some((url) => url.includes('localhost'))) {
      ctx.addIssue({ code: 'custom', path: ['WEB_URL'], message: 'Use o endereço do site (ex.: https://kortaki.vercel.app)' })
    }
  })

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Variáveis de ambiente inválidas:', z.flattenError(parsed.error).fieldErrors)
  process.exit(1)
}

export const env = parsed.data
