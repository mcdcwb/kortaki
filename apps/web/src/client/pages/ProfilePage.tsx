import { ChevronRight, Heart, Info, Lock, LogOut, Repeat } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { Button } from '../../components/Button'
import { FormAlert } from '../../components/FormAlert'
import { PhotoPicker } from '../../components/PhotoPicker'
import { SavedMessage } from '../../components/SavedMessage'
import { PasswordField, TextField } from '../../components/TextField'
import { checkFields, CPF_LOCKED, isDemoAccount } from '../../lib/documents'
import { formatPhone } from '../../lib/phone'
import { useAuthedRequest } from '../../lib/use-authed-request'
import { useFormSubmit } from '../../lib/use-form-submit'
import { RemindersCard, turnOffRemindersOnThisDevice } from '../RemindersCard'
import { useChangeEmail, useChangePassword, useRemoveAvatar, useUpdateProfile, useUploadAvatar } from '../queries'
import { AddressSection } from '../AddressSection'
import { ClientHeader } from '../ClientHeader'
import { CpfSheet } from '../CpfForm'
import { AppearanceRow } from '../../components/Appearance'
import { RestoreDemoButton } from '../../components/RestoreDemoButton'

export function ProfilePage() {
  const { user, logout } = useAuth()
  const update = useUpdateProfile()
  const [addingCpf, setAddingCpf] = useState(false)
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
    const { user: saved } = await update.mutateAsync({ phone })
    setPhone(saved.phone ? formatPhone(saved.phone) : '')
    setSavedAt(Date.now())
  })

  return (
    <>
      <ClientHeader title="Perfil" backTo="/inicio" />

      <ProfilePhoto />

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormAlert message={formError} />

        {/* Name and CPF: locked (the API refuses changes too) */}
        <div className="space-y-3 rounded-2xl bg-muted/70 p-4">
          <LockedField label="Nome" value={user?.name ?? ''} />
          {user?.cpfMasked ? (
            <LockedField label="CPF" value={user.cpfMasked} />
          ) : (
            <div>
              <p className="mb-1.5 text-sm font-medium text-ink">CPF</p>
              <Button type="button" variant="secondary" onClick={() => setAddingCpf(true)}>
                Adicionar CPF
              </Button>
            </div>
          )}
          <p className="flex items-start gap-1.5 text-sm text-ink-muted">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            {CPF_LOCKED}
          </p>
        </div>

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

        <div className="pt-2">
          <Button type="submit" loading={submitting}>
            Salvar alterações
          </Button>
          <SavedMessage savedAt={savedAt} />
        </div>
      </form>

      <CpfSheet open={addingCpf} onClose={() => setAddingCpf(false)} />

      <EmailAndPassword />

      <AddressSection />

      <RemindersCard />

      <Link
        to="/perfil/planos"
        className="mt-3 flex w-full items-center gap-4 rounded-2xl bg-card px-5 py-4 font-medium text-ink ring-1 ring-line hover:bg-soft"
      >
        <Repeat className="size-6 text-ink-faint" aria-hidden />
        <span className="flex-1">Meus planos</span>
        <ChevronRight className="size-5 text-ink-subtle" aria-hidden />
      </Link>

      <Link
        to="/perfil/favoritos"
        className="mt-3 flex w-full items-center gap-4 rounded-2xl bg-card px-5 py-4 font-medium text-ink ring-1 ring-line hover:bg-soft"
      >
        <Heart className="size-6 text-ink-faint" aria-hidden />
        <span className="flex-1">Favoritos</span>
        <ChevronRight className="size-5 text-ink-subtle" aria-hidden />
      </Link>

      <AppearanceRow className="mt-3" />

      <RestoreDemoButton className="mt-3" />

      <button
        type="button"
        onClick={handleLogout}
        disabled={leaving}
        className="mt-3 flex w-full items-center gap-4 rounded-2xl bg-card px-5 py-4 text-left font-medium text-danger ring-1 ring-line hover:bg-danger-soft"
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
      large
    />
  )
}

/** A value the client sees but can't change (name, CPF). */
function LockedField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-ink">{label}</p>
      <p className="flex h-12 items-center justify-between gap-3 rounded-xl border border-line bg-soft px-4 text-base text-ink-faint">
        <span className="truncate">{value}</span>
        <Lock className="size-4 shrink-0" aria-label="Bloqueado" />
      </p>
    </div>
  )
}

// ─── Email and password ──────────────────────────────────

const cardClass = 'mt-6 rounded-2xl bg-card p-5 ring-1 ring-line'

/** "Trocar email" and "Trocar senha": both ask for the current password. */
function EmailAndPassword() {
  const { user } = useAuth()
  const [open, setOpen] = useState<'email' | 'password' | null>(null)
  const [savedAt, setSavedAt] = useState<{ what: 'email' | 'password'; at: number } | null>(null)

  if (isDemoAccount(user?.email)) {
    return (
      <section className={cardClass}>
        <h2 className="font-semibold text-ink">Email e senha</h2>
        <p className="mt-1 text-sm text-ink-muted">{user?.email}</p>
        <p className="mt-3 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          Esta é a conta de demonstração: o email e a senha não podem ser trocados.
        </p>
      </section>
    )
  }

  const done = (what: 'email' | 'password') => {
    setOpen(null)
    setSavedAt({ what, at: Date.now() })
  }

  return (
    <section className={cardClass}>
      <h2 className="font-semibold text-ink">Email e senha</h2>

      <div className="mt-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-ink-faint">Email</p>
          <p className="truncate font-medium text-ink">{user?.email}</p>
        </div>
        {open !== 'email' && (
          <button type="button" onClick={() => setOpen('email')} className={linkButtonClass}>
            Trocar email
          </button>
        )}
      </div>
      {open === 'email' && <ChangeEmailForm onDone={() => done('email')} onCancel={() => setOpen(null)} />}
      {savedAt?.what === 'email' && <SavedMessage savedAt={savedAt.at} />}

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line-soft pt-4">
        <div>
          <p className="text-sm text-ink-faint">Senha</p>
          <p className="font-medium tracking-widest text-ink" aria-label="Senha escondida">
            ••••••••
          </p>
        </div>
        {open !== 'password' && (
          <button type="button" onClick={() => setOpen('password')} className={linkButtonClass}>
            Trocar senha
          </button>
        )}
      </div>
      {open === 'password' && <ChangePasswordForm onDone={() => done('password')} onCancel={() => setOpen(null)} />}
      {savedAt?.what === 'password' && <SavedMessage savedAt={savedAt.at} />}
    </section>
  )
}

const linkButtonClass = 'shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-ink hover:bg-muted'

type SubFormProps = { onDone: () => void; onCancel: () => void }

function FormButtons({ submitting, onCancel }: { submitting: boolean; onCancel: () => void }) {
  return (
    <div className="flex gap-3">
      <Button type="button" variant="secondary" onClick={onCancel}>
        Cancelar
      </Button>
      <Button type="submit" loading={submitting}>
        Salvar
      </Button>
    </div>
  )
}

function ChangeEmailForm({ onDone, onCancel }: SubFormProps) {
  const change = useChangeEmail()
  const [email, setEmail] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    checkFields({
      email: !email.trim() ? 'Informe o novo email' : !/^\S+@\S+\.\S+$/.test(email.trim()) && 'Email inválido',
      currentPassword: !currentPassword && 'Informe sua senha atual',
    })
    await change.mutateAsync({ email, currentPassword })
    onDone()
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
      <FormAlert message={formError} />
      <TextField
        label="Novo email"
        type="email"
        inputMode="email"
        autoComplete="email"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value)
          clearFieldError('email')
        }}
        error={fieldErrors.email}
      />
      <PasswordField
        label="Senha atual"
        autoComplete="current-password"
        value={currentPassword}
        onChange={(e) => {
          setCurrentPassword(e.target.value)
          clearFieldError('currentPassword')
        }}
        error={fieldErrors.currentPassword}
      />
      <FormButtons submitting={submitting} onCancel={onCancel} />
    </form>
  )
}

function ChangePasswordForm({ onDone, onCancel }: SubFormProps) {
  const change = useChangePassword()
  const [values, setValues] = useState({ currentPassword: '', newPassword: '', newPasswordConfirmation: '' })

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    // Same rules as the sign-up (and the API)
    checkFields({
      currentPassword: !values.currentPassword && 'Informe sua senha atual',
      newPassword:
        values.newPassword.length < 8
          ? 'A senha precisa ter pelo menos 8 caracteres'
          : values.newPassword.length > 72 && 'A senha pode ter no máximo 72 caracteres',
      newPasswordConfirmation: values.newPassword !== values.newPasswordConfirmation && 'As senhas não são iguais',
    })
    await change.mutateAsync(values)
    onDone()
  })

  const field = (name: keyof typeof values) => ({
    value: values[name],
    error: fieldErrors[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setValues((current) => ({ ...current, [name]: e.target.value }))
      clearFieldError(name)
    },
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
      <FormAlert message={formError} />
      <PasswordField label="Senha atual" autoComplete="current-password" {...field('currentPassword')} />
      <PasswordField
        label="Nova senha"
        autoComplete="new-password"
        placeholder="Pelo menos 8 caracteres"
        {...field('newPassword')}
      />
      <PasswordField label="Repita a nova senha" autoComplete="new-password" {...field('newPasswordConfirmation')} />
      <FormButtons submitting={submitting} onCancel={onCancel} />
    </form>
  )
}
