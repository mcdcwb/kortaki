import { ChevronRight, Heart, LogOut, Repeat } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { Button } from '../../components/Button'
import { FormAlert } from '../../components/FormAlert'
import { PhotoPicker } from '../../components/PhotoPicker'
import { SavedMessage } from '../../components/SavedMessage'
import { TextField } from '../../components/TextField'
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
        to="/perfil/planos"
        className="mt-3 flex w-full items-center gap-4 rounded-2xl bg-white px-5 py-4 font-medium text-zinc-900 ring-1 ring-zinc-200 hover:bg-zinc-50"
      >
        <Repeat className="size-6 text-zinc-500" aria-hidden />
        <span className="flex-1">Meus planos</span>
        <ChevronRight className="size-5 text-zinc-400" aria-hidden />
      </Link>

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

function ProfilePhoto() {
  const { user } = useAuth()
  const upload = useUploadAvatar()
  const remove = useRemoveAvatar()

  return (
    <PhotoPicker
      name={user?.name ?? ''}
      url={user?.avatarUrl}
      onPick={(image) => upload.mutateAsync(image)}
      onRemove={() => remove.mutateAsync()}
      menu
    />
  )
}
