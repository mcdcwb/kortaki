import { ChevronDown } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { SavedMessage } from '../components/SavedMessage'
import { TextField } from '../components/TextField'
import { addressErrors, addressSummary, toAddressForm, type AddressForm } from '../lib/address'
import { lookupCep } from '../lib/cep'
import { checkFields } from '../lib/documents'
import { formatZipCode } from '../lib/format'
import { useFormSubmit } from '../lib/use-form-submit'
import { useRemoveAddress, useSaveAddress } from './queries'

/** Under the CEP field after a lookup that didn't fill the address. */
type CepNote = 'not-found' | 'failed' | null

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
  const [looking, setLooking] = useState(false)
  const [cepNote, setCepNote] = useState<CepNote>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)
  const numberRef = useRef<HTMLDivElement>(null)
  const lookup = useRef<{ cep: string; controller: AbortController } | null>(null)

  // Leaving the screen in the middle of a lookup: cancel it
  useEffect(() => () => lookup.current?.controller.abort(), [])

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    checkFields(addressErrors(values)) // same rules as the API, before sending
    const { user: savedUser } = await save.mutateAsync(values)
    setValues(toAddressForm(savedUser.address))
    setSavedAt(Date.now())
  })

  function set(field: keyof AddressForm, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    clearFieldError(field)
  }

  async function searchCep(cep: string) {
    lookup.current?.controller.abort() // a newer CEP replaces the previous lookup
    const controller = new AbortController()
    lookup.current = { cep, controller }
    setLooking(true)
    setCepNote(null)
    try {
      const result = await lookupCep(cep, controller.signal)
      if (result.status === 'found') {
        // Filled in, but still editable (some CEPs come without street)
        const { street, neighborhood, city, state } = result.address
        setValues((current) => ({ ...current, street, neighborhood, city, state }))
        for (const field of ['street', 'neighborhood', 'city', 'state']) clearFieldError(field)
        numberRef.current?.querySelector('input')?.focus()
      } else {
        setCepNote(result.status)
      }
    } catch {
      return // cancelled: another lookup took its place
    } finally {
      if (lookup.current?.controller === controller) setLooking(false)
    }
  }

  function changeZipCode(value: string) {
    const formatted = formatZipCode(value)
    set('zipCode', formatted)
    setCepNote(null)
    const digits = formatted.replace(/\D/g, '')
    if (digits.length === 8) {
      if (lookup.current?.cep !== digits) searchCep(digits)
    } else {
      lookup.current?.controller.abort()
      lookup.current = null
      setLooking(false)
    }
  }

  async function handleRemove() {
    if (!window.confirm('Remover seu endereço?')) return
    setRemoveError(null)
    try {
      await remove.mutateAsync()
      setValues(toAddressForm(null))
      setCepNote(null)
    } catch {
      setRemoveError('Não foi possível remover o endereço. Tente novamente.')
    }
  }

  const field = (name: keyof AddressForm) => ({
    value: values[name],
    error: fieldErrors[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(name, e.target.value),
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormAlert message={formError ?? removeError} />

      <div>
        <TextField
          label="CEP"
          inputMode="numeric"
          autoComplete="postal-code"
          placeholder="00000-000"
          value={values.zipCode}
          onChange={(e) => changeZipCode(e.target.value)}
          error={fieldErrors.zipCode}
          aria-busy={looking}
          trailing={
            looking && (
              <span className="flex items-center gap-2 pr-2 text-sm text-zinc-500" role="status">
                <span
                  className="size-4 animate-spin rounded-full border-2 border-zinc-200 border-t-zinc-900"
                  aria-hidden
                />
                Buscando...
              </span>
            )
          }
        />
        {cepNote && (
          <p className="mt-1.5 text-sm text-amber-700" role="status">
            {cepNote === 'not-found'
              ? 'CEP não encontrado. Preencha o endereço abaixo.'
              : 'Não foi possível buscar o CEP agora. Preencha o endereço abaixo.'}
          </p>
        )}
      </div>

      <TextField label="Rua" autoComplete="address-line1" {...field('street')} />
      <div ref={numberRef}>
        <TextField label="Número" inputMode="text" {...field('number')} />
      </div>
      <TextField
        label="Complemento (opcional)"
        autoComplete="address-line2"
        placeholder="Apto, bloco, casa..."
        {...field('complement')}
      />
      <TextField label="Bairro" {...field('neighborhood')} />
      <TextField label="Cidade" autoComplete="address-level2" {...field('city')} />
      <TextField
        label="Estado"
        autoComplete="address-level1"
        autoCapitalize="characters"
        placeholder="PR"
        maxLength={2}
        {...field('state')}
        onChange={(e) => set('state', e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase())}
      />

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
