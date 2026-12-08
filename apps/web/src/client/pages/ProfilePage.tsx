import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { Button } from '../../components/Button'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { SavedMessage } from '../../components/SavedMessage'
import { TextField } from '../../components/TextField'
import { formatPhone } from '../../lib/phone'
import { useFormSubmit } from '../../lib/use-form-submit'
import { useUpdateProfile } from '../queries'

export function ProfilePage() {
  const { user, logout } = useAuth()
  const update = useUpdateProfile()
  const [name, setName] = useState(user?.name ?? '')
  const [phone, setPhone] = useState(user?.phone ? formatPhone(user.phone) : '')
  const [savedAt, setSavedAt] = useState<number | null>(null)

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    const { user: saved } = await update.mutateAsync({ name, phone })
    setName(saved.name)
    setPhone(saved.phone ? formatPhone(saved.phone) : '')
    setSavedAt(Date.now())
  })

  return (
    <>
      <PageHeader title="Perfil" />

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

      <button
        type="button"
        onClick={() => logout()}
        className="mt-4 flex w-full items-center gap-4 rounded-2xl bg-white px-5 py-4 text-left font-medium text-red-600 ring-1 ring-zinc-200 hover:bg-red-50"
      >
        <LogOut className="size-6" aria-hidden />
        Sair
      </button>
    </>
  )
}
