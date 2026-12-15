import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { AddressFields } from '../components/AddressFields'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { SavedMessage } from '../components/SavedMessage'
import { addressErrors, addressSummary, toAddressForm, type AddressForm } from '../lib/address'
import { checkFields } from '../lib/documents'
import { useFormSubmit } from '../lib/use-form-submit'
import { useRemoveAddress, useSaveAddress } from './queries'

/**
 * Perfil > "Endereço": opens and closes like the "Histórico". Starts closed;
 * closed with an address saved, the title shows it in one line.
 */
export function AddressSection() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const contentId = useId()
  const saved = user?.address ?? null

  return (
    <section className="mt-6 rounded-2xl bg-white ring-1 ring-zinc-200">
      <h2>
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-controls={contentId}
          className="flex w-full items-center justify-between gap-3 rounded-2xl px-5 py-4 text-left hover:bg-zinc-50"
        >
          <span className="min-w-0">
            <span className="block font-semibold text-zinc-900">Endereço</span>
            {!open && (
              <span className="block truncate text-sm font-normal text-zinc-500">
                {saved ? addressSummary(saved) : 'Não informado'}
              </span>
            )}
          </span>
          <ChevronDown
            className={`size-5 shrink-0 text-zinc-500 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden
          />
        </button>
      </h2>
      <div id={contentId} hidden={!open} className="px-5 pb-5">
        {/* Only while open: closing and opening again shows what is saved */}
        {open && <AddressFormFields />}
      </div>
    </section>
  )
}

function AddressFormFields() {
  const { user } = useAuth()
  const save = useSaveAddress()
  const remove = useRemoveAddress()
  const [values, setValues] = useState(() => toAddressForm(user?.address ?? null))
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    checkFields(addressErrors(values)) // same rules as the API, before sending
    const { user: savedUser } = await save.mutateAsync(values)
    setValues(toAddressForm(savedUser.address))
    setSavedAt(Date.now())
  })

  function change(changes: Partial<AddressForm>) {
    setValues((current) => ({ ...current, ...changes }))
    for (const field of Object.keys(changes)) clearFieldError(field)
  }

  async function handleRemove() {
    if (!window.confirm('Remover seu endereço?')) return
    setRemoveError(null)
    try {
      await remove.mutateAsync()
      setValues(toAddressForm(null))
    } catch {
      setRemoveError('Não foi possível remover o endereço. Tente novamente.')
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormAlert message={formError ?? removeError} />

      <AddressFields values={values} onChange={change} errors={fieldErrors} />

      <div className="space-y-3 pt-2">
        <Button type="submit" loading={submitting}>
          Salvar endereço
        </Button>
        {user?.address && (
          <button
            type="button"
            onClick={handleRemove}
            disabled={remove.isPending}
            className="flex h-12 w-full items-center justify-center rounded-xl text-base font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
          >
            {remove.isPending ? 'Removendo...' : 'Remover endereço'}
          </button>
        )}
        <SavedMessage savedAt={savedAt} />
      </div>
    </form>
  )
}
