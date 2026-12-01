import { randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { env } from '../env.js'
import { HttpError } from './http-error.js'

// Images are saved to a local folder for now. To move to a cloud service
// (Cloudinary, S3...) later, only this file needs to change.

export const MAX_IMAGE_SIZE_MB = 2
export const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024

/** Public address prefix of saved files, e.g. http://localhost:3333/uploads/ */
const PUBLIC_PREFIX = `${env.API_PUBLIC_URL}/uploads/`

type ImageType = { ext: string; matches: (b: Buffer) => boolean }

// Checks the first bytes of the file, not just the name or the type the
// browser says it is, so a renamed file can't pass as an image.
const IMAGE_TYPES: ImageType[] = [
  { ext: 'jpg', matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    ext: 'png',
    matches: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    ext: 'webp',
    matches: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
  },
]

/** Saves the image and returns its public URL. Accepts JPG, PNG and WebP. */
export async function saveImage(file: Buffer): Promise<string> {
  const type = IMAGE_TYPES.find((t) => t.matches(file))
  if (!type) throw new HttpError(400, 'Envie uma imagem JPG, PNG ou WebP')

  const fileName = `${randomUUID()}.${type.ext}`
  await mkdir(env.UPLOADS_DIR, { recursive: true })
  await writeFile(path.join(env.UPLOADS_DIR, fileName), file)

  return PUBLIC_PREFIX + fileName
}

/** Deletes an image saved by saveImage. Ignores URLs that aren't ours. */
export async function deleteImage(url: string | null | undefined): Promise<void> {
  if (!url?.startsWith(PUBLIC_PREFIX)) return

  const fileName = path.basename(url.slice(PUBLIC_PREFIX.length))
  try {
    await unlink(path.join(env.UPLOADS_DIR, fileName))
  } catch {
    // Already gone: nothing to do
  }
}
