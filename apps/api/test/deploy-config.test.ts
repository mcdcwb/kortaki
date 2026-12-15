import { describe, expect, it } from 'vitest'
import { envSchema } from '../src/env.js'
import {
  cloudinaryPublicId,
  cloudinarySignature,
  cloudinaryStorage,
  parseCloudinaryUrl,
} from '../src/lib/storage.js'
import { api, TINY_PNG } from './helpers.js'

describe('variáveis de ambiente', () => {
  const base = { DATABASE_URL: 'postgresql://x', JWT_SECRET: 'a'.repeat(40) }

  it('WEB_URL aceita vários endereços separados por vírgula', () => {
    const env = envSchema.parse({ ...base, WEB_URL: 'https://kortaki.vercel.app/, https://kortaki.com' })
    expect(env.WEB_URL).toEqual(['https://kortaki.vercel.app', 'https://kortaki.com'])
  })

  it('em produção exige Cloudinary, JWT_SECRET de verdade e o endereço do site', () => {
    const result = envSchema.safeParse({
      ...base,
      NODE_ENV: 'production',
      JWT_SECRET: 'troque-por-um-valor-aleatorio-e-longo',
    })
    expect(result.success).toBe(false)
    const fields = result.error!.issues.map((i) => i.path.join('.')).sort()
    expect(fields).toEqual(['CLOUDINARY_URL', 'JWT_SECRET', 'WEB_URL'])
  })

  it('em produção com tudo certo, passa', () => {
    const result = envSchema.safeParse({
      ...base,
      NODE_ENV: 'production',
      WEB_URL: 'https://kortaki.vercel.app',
      CLOUDINARY_URL: 'cloudinary://123:abc@minha-nuvem',
    })
    expect(result.success).toBe(true)
  })

  it('chaves VAPID: as duas ou nenhuma; CRON_SECRET curto dá erro', () => {
    expect(envSchema.safeParse({ ...base, VAPID_PUBLIC_KEY: 'abc' }).success).toBe(false)
    expect(envSchema.safeParse({ ...base, VAPID_PUBLIC_KEY: 'abc', VAPID_PRIVATE_KEY: 'def' }).success).toBe(true)
    expect(envSchema.parse({ ...base, VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '' }).VAPID_PUBLIC_KEY).toBeUndefined()
    expect(envSchema.safeParse({ ...base, CRON_SECRET: 'curto' }).success).toBe(false)
  })

  it('Stripe: só chave de teste; uma chave sozinha não impede a API de ligar', () => {
    const ok = { STRIPE_SECRET_KEY: 'sk_test_abc', STRIPE_WEBHOOK_SECRET: 'whsec_abc' }
    expect(envSchema.safeParse({ ...base, ...ok }).success).toBe(true)
    expect(envSchema.safeParse({ ...base, ...ok, STRIPE_SECRET_KEY: 'sk_live_abc' }).success).toBe(false)
    expect(envSchema.safeParse({ ...base, STRIPE_SECRET_KEY: 'sk_test_abc' }).success).toBe(true)
    expect(envSchema.safeParse({ ...base, ...ok, STRIPE_WEBHOOK_SECRET: 'abc' }).success).toBe(false)
    expect(envSchema.parse({ ...base, STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '' }).STRIPE_SECRET_KEY).toBeUndefined()
  })

  it('CLOUDINARY_URL vazio = pasta local; formato errado = erro', () => {
    expect(envSchema.parse({ ...base, CLOUDINARY_URL: '' }).CLOUDINARY_URL).toBeUndefined()
    expect(envSchema.safeParse({ ...base, CLOUDINARY_URL: 'https://cloudinary.com' }).success).toBe(false)
  })
})

describe('CORS', () => {
  it('libera o site configurado e não libera outros', async () => {
    const ok = await api().get('/health').set('Origin', 'http://localhost:5173')
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173')

    const other = await api().get('/health').set('Origin', 'https://site-estranho.com')
    expect(other.headers['access-control-allow-origin']).toBeUndefined()
  })
})

describe('imagens no Cloudinary', () => {
  const config = parseCloudinaryUrl('cloudinary://123456:segredo@minha-nuvem')

  it('lê o CLOUDINARY_URL', () => {
    expect(config).toEqual({ cloudName: 'minha-nuvem', apiKey: '123456', apiSecret: 'segredo' })
  })

  it('assina como a documentação do Cloudinary', () => {
    // Exemplo da documentação oficial ("Generating authentication signatures")
    const signature = cloudinarySignature(
      { eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop', public_id: 'sample_image', timestamp: 1315060510 },
      'abcd',
    )
    expect(signature).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e')
  })

  it('reconhece só as imagens do app', () => {
    const base = 'https://res.cloudinary.com/minha-nuvem/image/upload'
    expect(cloudinaryPublicId(`${base}/v1712/kortaki/abc-123.webp`, 'minha-nuvem')).toBe('kortaki/abc-123')
    expect(cloudinaryPublicId(`${base}/kortaki/abc.png`, 'minha-nuvem')).toBe('kortaki/abc')
    expect(cloudinaryPublicId(`${base}/v1/outra-pasta/abc.png`, 'minha-nuvem')).toBeNull()
    expect(cloudinaryPublicId('https://res.cloudinary.com/outra/image/upload/kortaki/a.png', 'minha-nuvem')).toBeNull()
    expect(cloudinaryPublicId('http://localhost:3333/uploads/a.png', 'minha-nuvem')).toBeNull()
  })

  it('envia e apaga com requisições assinadas', async () => {
    const calls: { url: string; form: FormData }[] = []
    const fakeFetch = (async (url: string, init: { body: FormData }) => {
      calls.push({ url, form: init.body })
      const body = url.endsWith('/upload')
        ? { secure_url: 'https://res.cloudinary.com/minha-nuvem/image/upload/v1/kortaki/novo.png' }
        : { result: 'ok' }
      return new Response(JSON.stringify(body), { status: 200 })
    }) as unknown as typeof fetch

    const storage = cloudinaryStorage(config, fakeFetch)
    const url = await storage.save(TINY_PNG, { ext: 'png', mime: 'image/png', matches: () => true })
    expect(url).toBe('https://res.cloudinary.com/minha-nuvem/image/upload/v1/kortaki/novo.png')

    const upload = calls[0]
    expect(upload.url).toBe('https://api.cloudinary.com/v1_1/minha-nuvem/image/upload')
    expect(upload.form.get('public_id')).toMatch(/^kortaki\/[0-9a-f-]{36}$/)
    expect(upload.form.get('api_key')).toBe('123456')
    expect(upload.form.get('signature')).toBe(
      cloudinarySignature(
        { public_id: upload.form.get('public_id') as string, timestamp: upload.form.get('timestamp') as string },
        'segredo',
      ),
    )
    expect((upload.form.get('file') as Blob).type).toBe('image/png')

    await storage.remove(url)
    expect(calls[1].url).toBe('https://api.cloudinary.com/v1_1/minha-nuvem/image/destroy')
    expect(calls[1].form.get('public_id')).toBe('kortaki/novo')

    // Imagem que não é do app: nem chama o Cloudinary
    await storage.remove('https://exemplo.com/foto.png')
    expect(calls).toHaveLength(2)
  })

  it('erro do Cloudinary vira erro com a mensagem dele', async () => {
    const failing = (async () =>
      new Response(JSON.stringify({ error: { message: 'Invalid Signature' } }), { status: 401 })) as unknown as typeof fetch
    const storage = cloudinaryStorage(config, failing)
    await expect(storage.save(TINY_PNG, { ext: 'png', mime: 'image/png', matches: () => true })).rejects.toThrow(
      /Invalid Signature/,
    )
  })
})
