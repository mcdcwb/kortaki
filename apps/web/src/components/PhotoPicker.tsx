import { Camera, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { ApiError } from '../lib/api'
import { resizeImage } from '../lib/image'
import { Avatar } from './Avatar'
import { FormAlert } from './FormAlert'

/** Max size (in pixels) of a profile photo after shrinking on the phone. */
const PHOTO_MAX_SIZE = 400

type PhotoPickerProps = {
  /** Its first letter shows when there is no photo */
  name: string
  url: string | null | undefined
  /** Receives the photo already shrunk; throws to show an error */
  onPick: (image: Blob) => Promise<unknown>
  onRemove: () => Promise<unknown>
  /** Something else is sending the photo (shows the spinner) */
  busy?: boolean
}

/**
 * Round profile photo with "Adicionar foto" / "Trocar foto" and "Remover"
 * (client's Perfil and the owner's professional form).
 */
export function PhotoPicker({ name, url, onPick, onRemove, busy: busyOutside = false }: PhotoPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = working || busyOutside
  const hasPhoto = Boolean(url)

  async function run(action: () => Promise<unknown>, fallback: string) {
    setError(null)
    setWorking(true)
    try {
      await action()
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : fallback)
    } finally {
      setWorking(false)
      if (inputRef.current) inputRef.current.value = '' // allows picking the same file again
    }
  }

  function handleFile(file: File | undefined) {
    if (!file) return
    run(async () => onPick(await resizeImage(file, PHOTO_MAX_SIZE)), 'Não foi possível enviar a foto.')
  }

  const pick = () => inputRef.current?.click()

  return (
    <section className="mb-6 flex items-center gap-4">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      <button
        type="button"
        onClick={pick}
        disabled={busy}
        aria-label={hasPhoto ? 'Trocar foto' : 'Adicionar foto'}
        className="relative shrink-0 rounded-full"
      >
        <Avatar name={name || '?'} url={url} size="size-20" textSize="text-3xl" />
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-white/60">
            <span className="size-6 animate-spin rounded-full border-4 border-zinc-200 border-t-zinc-900" />
          </span>
        )}
        <span className="absolute -right-1 -bottom-1 flex size-8 items-center justify-center rounded-full bg-zinc-900 text-white ring-4 ring-zinc-50">
          <Camera className="size-4" aria-hidden />
        </span>
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap gap-x-2 gap-y-1">
          <button
            type="button"
            onClick={pick}
            disabled={busy}
            className="rounded-lg px-2 py-1 text-sm font-semibold text-zinc-900 hover:bg-zinc-100"
          >
            {hasPhoto ? 'Trocar foto' : 'Adicionar foto'}
          </button>
          {hasPhoto && (
            <button
              type="button"
              onClick={() => run(onRemove, 'Não foi possível remover a foto.')}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-zinc-500 hover:bg-zinc-100 hover:text-red-600"
            >
              <Trash2 className="size-4" aria-hidden />
              Remover
            </button>
          )}
        </div>
        {error && (
          <div className="mt-2">
            <FormAlert message={error} />
          </div>
        )}
      </div>
    </section>
  )
}
