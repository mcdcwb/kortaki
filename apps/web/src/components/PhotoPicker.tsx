import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { ApiError } from '../lib/api'
import { resizeImage } from '../lib/image'
import { Avatar } from './Avatar'
import { BottomSheet, SheetButton } from './BottomSheet'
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
  /**
   * Tapping the photo opens a menu from the bottom ("Trocar foto", "Remover foto",
   * "Cancelar") instead of the buttons beside it (client's Perfil).
   */
  menu?: boolean
  /** Bigger photo (about 30%), centered, with the error below it (client's Perfil) */
  large?: boolean
}

/**
 * Round profile photo with "Adicionar foto" / "Trocar foto" and "Remover"
 * (owner's professional form), or with a menu when tapping it (client's Perfil).
 */
export function PhotoPicker({
  name,
  url,
  onPick,
  onRemove,
  busy: busyOutside = false,
  menu = false,
  large = false,
}: PhotoPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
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
  const remove = () => run(onRemove, 'Não foi possível remover a foto.')

  return (
    <section className={large ? 'mb-6 flex flex-col items-center gap-3' : 'mb-6 flex items-center gap-4'}>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      <button
        type="button"
        onClick={menu ? () => setMenuOpen(true) : pick}
        disabled={busy}
        aria-label={menu ? 'Foto de perfil' : hasPhoto ? 'Trocar foto' : 'Adicionar foto'}
        aria-haspopup={menu ? 'dialog' : undefined}
        className="relative shrink-0 rounded-full"
      >
        {/* large: 104px instead of 80px (+30%); the spinner and the camera grow along */}
        <Avatar
          name={name || '?'}
          url={url}
          size={large ? 'size-26' : 'size-20'}
          textSize={large ? 'text-4xl' : 'text-3xl'}
        />
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-white/60">
            <span
              className={`animate-spin rounded-full border-4 border-zinc-200 border-t-zinc-900 ${large ? 'size-8' : 'size-6'}`}
            />
          </span>
        )}
        <span
          className={`absolute -right-1 -bottom-1 flex items-center justify-center rounded-full bg-zinc-900 text-white ring-4 ring-zinc-50 ${
            large ? 'size-10' : 'size-8'
          }`}
        >
          <Camera className={large ? 'size-5' : 'size-4'} aria-hidden />
        </span>
      </button>

      {/* Centered: the error goes under the photo (and the box disappears when empty) */}
      <div className={large ? 'w-full empty:hidden' : 'min-w-0 flex-1'}>
        {!menu && (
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
                onClick={remove}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-zinc-500 hover:bg-zinc-100 hover:text-red-600"
              >
                <Trash2 className="size-4" aria-hidden />
                Remover
              </button>
            )}
          </div>
        )}
        {error && (
          <div className="mt-2">
            <FormAlert message={error} />
          </div>
        )}
      </div>

      {menu && (
        <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Foto de perfil">
          <div className="space-y-1">
            <SheetButton
              icon={<ImagePlus className="size-5" aria-hidden />}
              label={hasPhoto ? 'Trocar foto' : 'Adicionar foto'}
              onClick={() => {
                setMenuOpen(false)
                pick() // still inside the tap, so the browser opens the file picker
              }}
            />
            {hasPhoto && (
              <SheetButton
                icon={<Trash2 className="size-5" aria-hidden />}
                label="Remover foto"
                danger
                onClick={() => {
                  setMenuOpen(false)
                  if (window.confirm('Remover sua foto de perfil?')) remove()
                }}
              />
            )}
          </div>
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            className="mt-3 flex h-12 w-full items-center justify-center rounded-xl border border-zinc-300 bg-white text-base font-semibold text-zinc-900 hover:bg-zinc-50"
          >
            Cancelar
          </button>
        </BottomSheet>
      )}
    </section>
  )
}
