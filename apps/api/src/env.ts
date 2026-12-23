import 'dotenv/config'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

/** Optional text: empty = not set. */
const optionalSecret = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined)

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
    /**
     * Keys for push notifications (reminders). Create them with:
     * npx -w apps/api web-push generate-vapid-keys
     * Empty: reminders are turned off (the rest of the app works normally).
     */
    VAPID_PUBLIC_KEY: optionalSecret,
    VAPID_PRIVATE_KEY: optionalSecret,
    /** Contact sent to Google/Apple with each notification (https: or mailto:). */
    VAPID_SUBJECT: z.string().default('https://github.com/mcdcwb/kortaki'),
    /** Password of whoever calls POST /reminders/send (cron-job.org). Empty: the route is off. */
    CRON_SECRET: optionalSecret.refine(
      (value) => value === undefined || value.length >= 20,
      'CRON_SECRET precisa ter pelo menos 20 caracteres',
    ),
    /**
     * Contact (email or site) sent to the OpenStreetMap Nominatim with each address lookup,
     * as their usage rules ask. Optional: the app already identifies itself by name and site.
     */
    NOMINATIM_CONTACT: optionalSecret,
    /**
     * Stripe, TEST mode only (portfolio): subscription plans paid by card.
     * Secret key: Stripe dashboard > Developers > API keys ("sk_test_...").
     * Webhook secret: "whsec_..." from "stripe listen" (computer) or from the
     * webhook endpoint created in the dashboard (production).
     * Without both: plans show up, but "Assinar" is turned off (a warning is shown on start).
     */
    STRIPE_SECRET_KEY: optionalSecret.refine(
      (value) => value === undefined || /^(sk|rk)_test_/.test(value),
      'Use a chave de TESTE do Stripe (começa com sk_test_). Chaves de produção não são aceitas.',
    ),
    STRIPE_WEBHOOK_SECRET: optionalSecret.refine(
      (value) => value === undefined || value.startsWith('whsec_'),
      'STRIPE_WEBHOOK_SECRET começa com whsec_',
    ),
  })
  .superRefine((env, ctx) => {

    if (Boolean(env.VAPID_PUBLIC_KEY) !== Boolean(env.VAPID_PRIVATE_KEY)) {
      ctx.addIssue({
        code: 'custom',
        path: [env.VAPID_PUBLIC_KEY ? 'VAPID_PRIVATE_KEY' : 'VAPID_PUBLIC_KEY'],
        message: 'Preencha as duas chaves VAPID (pública e privada), ou deixe as duas vazias',
      })
    }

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
