import { createHash, randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { env } from '../env.js'
import { HttpError } from './http-error.js'

// Where uploaded images (logo, cover) are saved:
// - CLOUDINARY_URL set (production): in Cloudinary
// - not set (your computer): in a local folder, served by the API at /uploads

export const MAX_IMAGE_SIZE_MB = 2
export const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024

type ImageType = { ext: string; mime: string; matches: (b: Buffer) => boolean }

// Checks the first bytes of the file, not just the name or the type the
// browser says it is, so a renamed file can't pass as an image.
const IMAGE_TYPES: ImageType[] = [
  { ext: 'jpg', mime: 'image/jpeg', matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    ext: 'png',
    mime: 'image/png',
    matches: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    ext: 'webp',
    mime: 'image/webp',
    matches: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
  },
]

function detectImageType(file: Buffer): ImageType {
  const type = IMAGE_TYPES.find((t) => t.matches(file))
  if (!type) throw new HttpError(400, 'Envie uma imagem JPG, PNG ou WebP')
  return type
}

type Storage = {
  /** Saves the image and returns its public URL. */
  save: (file: Buffer, type: ImageType) => Promise<string>
  /** Deletes an image saved by "save". Ignores URLs that aren't ours. */
  remove: (url: string) => Promise<void>
}

// ─── Local folder ────────────────────────────────────────

function localStorage(dir: string, publicUrl: string): Storage {
  const prefix = `${publicUrl}/uploads/` // e.g. http://localhost:3333/uploads/

  return {
    async save(file, type) {
      const fileName = `${randomUUID()}.${type.ext}`
      await mkdir(dir, { recursive: true })
      await writeFile(path.join(dir, fileName), file)
      return prefix + fileName
    },
    async remove(url) {
      if (!url.startsWith(prefix)) return
      try {
        await unlink(path.join(dir, path.basename(url.slice(prefix.length))))
      } catch {
        // Already gone: nothing to do
      }
    },
  }
}

// ─── Cloudinary ──────────────────────────────────────────
// Uses Cloudinary's upload API directly (two calls: upload and destroy),
// so no extra package is needed.

/** Folder of the app's images inside Cloudinary. */
export const CLOUDINARY_FOLDER = 'kortaki'

export type CloudinaryConfig = { cloudName: string; apiKey: string; apiSecret: string }

/** "cloudinary://<api_key>:<api_secret>@<cloud_name>" -> its three parts. */
export function parseCloudinaryUrl(url: string): CloudinaryConfig {
  const parsed = new URL(url)
  return {
    cloudName: parsed.hostname,
    apiKey: decodeURIComponent(parsed.username),
    apiSecret: decodeURIComponent(parsed.password),
  }
}

/** Cloudinary's signature: SHA-1 of the sorted parameters + the API secret. */
export function cloudinarySignature(params: Record<string, string | number>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&')
  return createHash('sha1').update(toSign + apiSecret).digest('hex')
}

/** ".../image/upload/v1712/kortaki/abc.webp" -> "kortaki/abc" (null if not one of our images). */
export function cloudinaryPublicId(url: string, cloudName: string): string | null {
  const prefix = `https://res.cloudinary.com/${cloudName}/image/upload/`
  if (!url.startsWith(prefix)) return null
  const publicId = url
    .slice(prefix.length)
    .replace(/^v\d+\//, '') // version
    .replace(/\.[a-z0-9]+$/i, '') // extension
  return publicId.startsWith(`${CLOUDINARY_FOLDER}/`) ? publicId : null
}

export function cloudinaryStorage(config: CloudinaryConfig, fetchFn: typeof fetch = fetch): Storage {
  const endpoint = (action: string) => `https://api.cloudinary.com/v1_1/${config.cloudName}/image/${action}`
  const timestamp = () => Math.floor(Date.now() / 1000)

  /** Signed request to Cloudinary. */
  async function call(action: string, params: Record<string, string | number>, file?: Blob) {
    const form = new FormData()
    for (const [key, value] of Object.entries(params)) form.append(key, String(value))
    form.append('api_key', config.apiKey)
    form.append('signature', cloudinarySignature(params, config.apiSecret))
    if (file) form.append('file', file)

    const response = await fetchFn(endpoint(action), { method: 'POST', body: form })
    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null
    if (!response.ok) {
      const detail = (data?.error as { message?: string } | undefined)?.message ?? response.status
      throw new Error(`Cloudinary (${action}) falhou: ${detail}`)
    }
    return data ?? {}
  }

  return {
    async save(file, type) {
      const data = await call(
        'upload',
        { public_id: `${CLOUDINARY_FOLDER}/${randomUUID()}`, timestamp: timestamp() },
        new Blob([new Uint8Array(file)], { type: type.mime }),
      )
      if (typeof data.secure_url !== 'string') throw new Error('Cloudinary não devolveu o endereço da imagem')
      return data.secure_url
    },
    async remove(url) {
      const publicId = cloudinaryPublicId(url, config.cloudName)
      if (!publicId) return
      try {
        await call('destroy', { public_id: publicId, timestamp: timestamp() })
      } catch (error) {
        // The image was already replaced in the database: a leftover file is not worth an error for the user
        console.error(error)
      }
    },
  }
}

// ─── Chosen by the environment ───────────────────────────

const storage = env.CLOUDINARY_URL
  ? cloudinaryStorage(parseCloudinaryUrl(env.CLOUDINARY_URL))
  : localStorage(env.UPLOADS_DIR, env.API_PUBLIC_URL)

/** Saves the image and returns its public URL. Accepts JPG, PNG and WebP. */
export async function saveImage(file: Buffer): Promise<string> {
  const type = detectImageType(file)
  try {
    return await storage.save(file, type)
  } catch (error) {
    console.error(error)
    throw new HttpError(502, 'Não foi possível salvar a imagem agora. Tente novamente em instantes.')
  }
}

/** Deletes an image saved by saveImage. Ignores URLs that aren't ours. */
export async function deleteImage(url: string | null | undefined): Promise<void> {
  if (url) await storage.remove(url)
}
