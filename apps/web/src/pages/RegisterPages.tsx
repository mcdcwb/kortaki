import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { AuthLayout } from '../components/AuthLayout'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { PasswordField, TextField } from '../components/TextField'
import { formatPhone } from '../lib/phone'
import { useFormSubmit } from '../lib/use-form-submit'

type FormValues = {
  businessName: string
  name: string
  email: string
  phone: string
  password: string
}

const emptyForm: FormValues = { businessName: '', name: '', email: '', phone: '', password: '' }

/** Sign-up form shared by clients and business owners. */
function RegisterForm({ business }: { business: boolean }) {
  const { registerClient, registerBusiness } = useAuth()
  const [values, setValues] = useState(emptyForm)

  // After sign-up, <GuestOnly> sends the user to the right page.
  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(() => {
    const data = {
      name: values.name,
      email: values.email,
      phone: values.phone,
      password: values.password,
    }
    return business
      ? registerBusiness({ ...data, businessName: values.businessName })
      : registerClient(data)
  })

  function update(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    clearFieldError(field)
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormAlert message={formError} />

      {business && (
        <TextField
          label="Nome do negócio"
          placeholder="Ex.: Barbearia do Zé"
          autoComplete="organization"
          value={values.businessName}
          onChange={(e) => update('businessName', e.target.value)}
          error={fieldErrors.businessName}
        />
      )}

      <TextField
        label={business ? 'Seu nome' : 'Nome'}
        autoComplete="name"
        autoCapitalize="words"
        value={values.name}
        onChange={(e) => update('name', e.target.value)}
        error={fieldErrors.name}
      />

      <TextField
        label="Celular"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder="(41) 99999-9999"
        value={values.phone}
        onChange={(e) => update('phone', formatPhone(e.target.value))}
        error={fieldErrors.phone}
      />

      <TextField
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        value={values.email}
        onChange={(e) => update('email', e.target.value)}
        error={fieldErrors.email}
      />

      <PasswordField
        label="Senha"
        autoComplete="new-password"
        placeholder="Pelo menos 8 caracteres"
        value={values.password}
        onChange={(e) => update('password', e.target.value)}
        error={fieldErrors.password}
      />

      <Button type="submit" loading={submitting} className="mt-2">
        {business ? 'Criar conta do negócio' : 'Criar conta'}
      </Button>
    </form>
  )
}

export function RegisterClientPage() {
  const [searchParams] = useSearchParams()
  // Keep "?voltar=" when going back to the login screen
  const loginLink = `/entrar${searchParams.size ? `?${searchParams}` : ''}`

  return (
    <AuthLayout
      title="Criar conta"
      subtitle="Cadastre-se para agendar seus horários."
      footer={
        <p>
          Já tem conta?{' '}
          <Link to={loginLink} className="font-semibold text-zinc-900 underline">
            Entrar
          </Link>
        </p>
      }
    >
      <RegisterForm business={false} />
    </AuthLayout>
  )
}

export function RegisterBusinessPage() {
  return (
    <AuthLayout
      title="Cadastre seu negócio"
      subtitle="Crie sua conta e receba agendamentos pelo seu link."
      footer={
        <p>
          Já tem conta?{' '}
          <Link to="/entrar" className="font-semibold text-zinc-900 underline">
            Entrar
          </Link>
        </p>
      }
    >
      <RegisterForm business />
    </AuthLayout>
  )
}
