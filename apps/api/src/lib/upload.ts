import multer from 'multer'
import { MAX_IMAGE_SIZE_BYTES } from './storage.js'

/**
 * Receives one image sent as multipart/form-data in a field named "image".
 * The file stays in memory (req.file.buffer) until saveImage stores it.
 */
export const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 1 },
}).single('image')
