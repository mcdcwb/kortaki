import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { switchAuthScreen } from '../auth/redirect'
import { AuthLayout } from '../components/AuthLayout'
import { Button } from '../components/Button'
import { EstablishmentTypeField } from '../components/EstablishmentTypeField'
import { FormAlert } from '../components/FormAlert'
import { PasswordField, TextField } from '../components/TextField'
import { checkFields, CPF_INVALID, formatCpf, formatTaxId, isValidCpf, isValidTaxId, TAX_ID_INVALID } from '../lib/documents'
import type { EstablishmentType } from '../lib/establishment-types'
import { formatPhone } from '../lib/phone'
import { useFormSubmit } from '../lib/use-form-submit'

type FormValues = {
  businessName: string
  businessType: EstablishmentType | ''
  /** Business's CPF or CNPJ (optional) */
  taxId: string
  name: string
  email: string
  phone: string
  /** Client's CPF (required) */
  cpf: string
  password: string
}

const emptyForm: FormValues = { businessName: '', businessType: '', taxId: '', name: '', email: '', phone: '', cpf: '', password: '' }

/** Sign-up form shared by clients and business owners. */
function RegisterForm({ business }: { business: boolean }) {
  const { registerClient, registerBusiness } = useAuth()
  const [values, setValues] = useState(emptyForm)

  // After sign-up, <GuestOnly> sends the user to the right page.
  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    // Same check as the API, before sending
    checkFields(
      business
        ? {
            businessType: !values.businessType && 'Escolha o tipo do negócio',
            taxId: !isValidTaxId(values.taxId) && TAX_ID_INVALID,
          }
        : { cpf: values.cpf ? !isValidCpf(values.cpf) && CPF_INVALID : 'Informe seu CPF' },
    )
    const data = {
      name: values.name,
      email: values.email,
      phone: values.phone,
      password: values.password,
    }
    return business
      ? registerBusiness({ ...data, businessName: values.businessName, businessType: values.businessType, taxId: values.taxId })
      : registerClient({ ...data, cpf: values.cpf })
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

      {business && (
        <EstablishmentTypeField
          value={values.businessType}
          onChange={(type) => update('businessType', type)}
          error={fieldErrors.businessType}
        />
      )}

      {business && (
        <TextField
          label="CPF ou CNPJ (opcional)"
          inputMode="text"
          autoCapitalize="characters"
          placeholder="000.000.000-00 ou 00.000.000/0000-00"
          value={values.taxId}
          onChange={(e) => update('taxId', formatTaxId(e.target.value))}
          error={fieldErrors.taxId}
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

      {!business && (
        <TextField
          label="CPF"
          inputMode="numeric"
          placeholder="000.000.000-00"
          value={values.cpf}
          onChange={(e) => update('cpf', formatCpf(e.target.value))}
          error={fieldErrors.cpf}
        />
      )}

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
  const loginLink = switchAuthScreen('/entrar', searchParams)

  return (
    <AuthLayout
      title="Criar conta"
      subtitle="Cadastre-se para agendar seus horários."
      footer={
        <p>
          Já tem conta?{' '}
          <Link to={loginLink} className="font-semibold text-ink underline">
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
  const [searchParams] = useSearchParams()

  return (
    <AuthLayout
      title="Cadastre seu negócio"
      subtitle="Crie sua conta e receba agendamentos pelo seu link."
      footer={
        <p>
          Já tem conta?{' '}
          <Link to={switchAuthScreen('/entrar', searchParams)} className="font-semibold text-ink underline">
            Entrar
          </Link>
        </p>
      }
    >
      <RegisterForm business />
    </AuthLayout>
  )
}
