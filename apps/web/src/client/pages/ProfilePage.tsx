import { Camera, ChevronRight, Heart, LogOut, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { FormAlert } from '../../components/FormAlert'
import { SavedMessage } from '../../components/SavedMessage'
import { TextField } from '../../components/TextField'
import { ApiError } from '../../lib/api'
import { resizeImage } from '../../lib/image'
import { formatPhone } from '../../lib/phone'
import { useAuthedRequest } from '../../lib/use-authed-request'
import { useFormSubmit } from '../../lib/use-form-submit'
import { RemindersCard, turnOffRemindersOnThisDevice } from '../RemindersCard'
import { useRemoveAvatar, useUpdateProfile, useUploadAvatar } from '../queries'
import { ClientHeader } from '../ClientHeader'

export function ProfilePage() {
  const { user, logout } = useAuth()
  const update = useUpdateProfile()
  const [name, setName] = useState(user?.name ?? '')
  const [phone, setPhone] = useState(user?.phone ? formatPhone(user.phone) : '')
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const request = useAuthedRequest()
  const [leaving, setLeaving] = useState(false)

  async function handleLogout() {
    setLeaving(true)
    await turnOffRemindersOnThisDevice(request) // another account may use this phone
    logout()
  }

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    const { user: saved } = await update.mutateAsync({ name, phone })
    setName(saved.name)
    setPhone(saved.phone ? formatPhone(saved.phone) : '')
    setSavedAt(Date.now())
  })

  return (
    <>
      <ClientHeader title="Perfil" backTo="/inicio" />

      <ProfilePhoto />

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormAlert message={formError} />

        <TextField
          label="Nome"
          autoComplete="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            clearFieldError('name')
          }}
          error={fieldErrors.name}
        />

        <TextField
          label="Celular"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => {
            setPhone(formatPhone(e.target.value))
            clearFieldError('phone')
          }}
          error={fieldErrors.phone}
        />

        <div>
          <TextField label="Email" value={user?.email ?? ''} readOnly disabled className="opacity-70" />
          <p className="mt-1.5 text-sm text-zinc-500">O email é usado para entrar e não pode ser alterado.</p>
        </div>

        <div className="pt-2">
          <Button type="submit" loading={submitting}>
            Salvar alterações
          </Button>
          <SavedMessage savedAt={savedAt} />
        </div>
      </form>

      <RemindersCard />

      <Link
        to="/perfil/favoritos"
        className="mt-3 flex w-full items-center gap-4 rounded-2xl bg-white px-5 py-4 font-medium text-zinc-900 ring-1 ring-zinc-200 hover:bg-zinc-50"
      >
        <Heart className="size-6 text-zinc-500" aria-hidden />
        <span className="flex-1">Favoritos</span>
        <ChevronRight className="size-5 text-zinc-400" aria-hidden />
      </Link>

      <button
        type="button"
        onClick={handleLogout}
        disabled={leaving}
        className="mt-3 flex w-full items-center gap-4 rounded-2xl bg-white px-5 py-4 text-left font-medium text-red-600 ring-1 ring-zinc-200 hover:bg-red-50"
      >
        <LogOut className="size-6" aria-hidden />
        {leaving ? 'Saindo...' : 'Sair'}
      </button>
    </>
  )
}

/** Max size (in pixels) of the photo after shrinking on the phone. */
const PHOTO_MAX_SIZE = 400

function ProfilePhoto() {
  const { user } = useAuth()
  const upload = useUploadAvatar()
  const remove = useRemoveAvatar()
  const inputRef = useRef<HTMLInputElement>(null)
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = preparing || upload.isPending || remove.isPending
  const hasPhoto = Boolean(user?.avatarUrl)

  async function handleFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setPreparing(true)
    try {
      const image = await resizeImage(file, PHOTO_MAX_SIZE)
      await upload.mutateAsync(image)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar a foto.')
    } finally {
      setPreparing(false)
      if (inputRef.current) inputRef.current.value = '' // allows picking the same file again
    }
  }

  async function handleRemove() {
    setError(null)
    try {
      await remove.mutateAsync()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível remover a foto.')
    }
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
        <Avatar name={user?.name ?? ''} url={user?.avatarUrl} size="size-20" textSize="text-3xl" />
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
              onClick={handleRemove}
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
