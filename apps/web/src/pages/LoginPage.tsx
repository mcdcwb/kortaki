import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { switchAuthScreen } from '../auth/redirect'
import { ThemeMenuButton } from '../components/Appearance'
import { AuthLayout } from '../components/AuthLayout'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { PasswordField, TextField } from '../components/TextField'
import { ApiError } from '../lib/api'
import { DEMO_CLIENT_EMAIL, DEMO_OWNER_EMAIL, DEMO_PASSWORD } from '../lib/demo'
import { useFormSubmit } from '../lib/use-form-submit'

export function LoginPage() {
  const { login } = useAuth()
  const [searchParams] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  // After login, <GuestOnly> sends the user to the right page.
  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(() =>
    login(email, password),
  )

  // Keep "?voltar=" when going to the sign-up screen
  const signUpLink = switchAuthScreen('/cadastro', searchParams)

  return (
    <AuthLayout
      title="Entrar"
      subtitle="Use seu email e senha para continuar."
      headerAction={<ThemeMenuButton />}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormAlert message={formError} />

        <TextField
          label="Email"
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
          label="Senha"
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
            clearFieldError('password')
          }}
          error={fieldErrors.password}
        />

        <Button type="submit" loading={submitting} className="mt-2">
          Entrar
        </Button>
      </form>

      {/* Sign-up right under the login: the two go together */}
      <div className="mt-6 space-y-3 text-center text-sm text-ink-muted">
        <p>
          Ainda não tem conta?{' '}
          <Link to={signUpLink} className="font-semibold text-ink underline">
            Cadastre-se
          </Link>
        </p>
        <p>
          Tem um negócio?{' '}
          <Link to="/cadastre-seu-negocio" className="font-semibold text-ink underline">
            Cadastre seu negócio
          </Link>
        </p>
      </div>

      {/* The demo is a part of its own, well apart at the bottom */}
      <DemoButtons />
    </AuthLayout>
  )
}

/** Try the app without signing up: logs in with the demo accounts. */
function DemoButtons() {
  const { login } = useAuth()
  const [loading, setLoading] = useState<'owner' | 'client' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function enter(who: 'owner' | 'client') {
    setError(null)
    setLoading(who)
    try {
      // After login, <GuestOnly> sends the user to the right page
      await login(who === 'owner' ? DEMO_OWNER_EMAIL : DEMO_CLIENT_EMAIL, DEMO_PASSWORD)
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? 'A demonstração ainda não foi preparada neste servidor (npm run db:seed).'
          : err instanceof ApiError
            ? err.message
            : 'Não foi possível entrar. Tente novamente.',
      )
      setLoading(null)
    }
  }

  return (
    <section className="mt-14">
      <div className="mb-4 flex items-center gap-3 text-sm text-ink-faint">
        <span className="h-px flex-1 bg-strong" />
        ou experimente sem cadastro
        <span className="h-px flex-1 bg-strong" />
      </div>
      <div className="space-y-3">
        <FormAlert message={error} />
        <Button variant="secondary" loading={loading === 'owner'} disabled={loading !== null} onClick={() => enter('owner')}>
          Entrar como dono (demo)
        </Button>
        <Button variant="secondary" loading={loading === 'client'} disabled={loading !== null} onClick={() => enter('client')}>
          Entrar como cliente (demo)
        </Button>
      </div>
    </section>
  )
}
