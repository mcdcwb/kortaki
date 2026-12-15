import { useState } from 'react'
import { BottomSheet } from '../components/BottomSheet'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { TextField } from '../components/TextField'
import { checkFields, CPF_INVALID, formatCpf, isValidCpf } from '../lib/documents'
import { useFormSubmit } from '../lib/use-form-submit'
import { useAddCpf } from './queries'

// Accounts created before the CPF existed: the client informs it once
// (Início banner, Perfil and the booking confirmation). After that it's locked.

type CpfFormProps = {
  onSaved?: () => void
  submitLabel?: string
}

export function CpfForm({ onSaved, submitLabel = 'Salvar CPF' }: CpfFormProps) {
  const addCpf = useAddCpf()
  const [value, setValue] = useState('')

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    checkFields({ cpf: value ? !isValidCpf(value) && CPF_INVALID : 'Informe seu CPF' })
    await addCpf.mutateAsync(value)
    onSaved?.()
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <FormAlert message={formError} />
      <TextField
        label="CPF"
        inputMode="numeric"
        placeholder="000.000.000-00"
        value={value}
        onChange={(e) => {
          setValue(formatCpf(e.target.value))
          clearFieldError('cpf')
        }}
        error={fieldErrors.cpf}
      />
      <p className="text-sm text-ink-faint">
        O CPF é informado uma vez só. Depois, para alterar, fale com o suporte.
      </p>
      <Button type="submit" loading={submitting}>
        {submitLabel}
      </Button>
    </form>
  )
}

/** The same form in a card that slides up from the bottom (Início and Perfil). */
export function CpfSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Adicionar CPF" subtitle="Complete seu cadastro para agendar.">
      {/* Only while open: opening again starts with an empty field */}
      {open && <CpfForm onSaved={onClose} />}
    </BottomSheet>
  )
}
