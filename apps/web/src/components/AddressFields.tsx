import { useEffect, useRef, useState } from 'react'
import type { AddressForm } from '../lib/address'
import { lookupCep } from '../lib/cep'
import { formatZipCode } from '../lib/format'
import { TextField } from './TextField'

// The address fields with the CEP lookup, the same for the client (Perfil >
// Endereço) and the business (Ajustes > Dados do negócio). The form around
// them keeps the values and saves.

type AddressFieldsProps = {
  values: AddressForm
  /** Changed fields (the form clears their errors) */
  onChange: (changes: Partial<AddressForm>) => void
  errors: Record<string, string | undefined>
}

/** Under the CEP field after a lookup that didn't fill the address. */
type CepNote = 'not-found' | 'failed' | null

export function AddressFields({ values, onChange, errors }: AddressFieldsProps) {
  const [looking, setLooking] = useState(false)
  const [cepNote, setCepNote] = useState<CepNote>(null)
  const numberRef = useRef<HTMLDivElement>(null)
  const lookup = useRef<{ cep: string; controller: AbortController } | null>(null)

  // Leaving the screen in the middle of a lookup: cancel it
  useEffect(() => () => lookup.current?.controller.abort(), [])

  /** ViaCEP (BrasilAPI as a backup): fills street, neighborhood, city and state, then goes to the number. */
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
        onChange({ street, neighborhood, city, state })
        numberRef.current?.querySelector('input')?.focus()
      } else {
        setCepNote(result.status) // not found / lookup failed: filled in by hand
      }
    } catch {
      return // cancelled: another lookup took its place
    } finally {
      if (lookup.current?.controller === controller) setLooking(false)
    }
  }

  function changeZipCode(value: string) {
    const formatted = formatZipCode(value)
    onChange({ zipCode: formatted })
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

  const field = (name: keyof AddressForm) => ({
    value: values[name],
    error: errors[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ [name]: e.target.value }),
  })

  // The note only makes sense while the CEP that was looked up is still there
  const showNote = cepNote && values.zipCode.replace(/\D/g, '').length === 8

  return (
    <>
      <div>
        <TextField
          label="CEP"
          inputMode="numeric"
          autoComplete="postal-code"
          placeholder="00000-000"
          value={values.zipCode}
          onChange={(e) => changeZipCode(e.target.value)}
          error={errors.zipCode}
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
        {showNote && (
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
        placeholder="Apto, sala, bloco..."
        {...field('complement')}
      />
      <TextField label="Bairro" {...field('neighborhood')} />
      <TextField label="Cidade" autoComplete="address-level2" {...field('city')} />
      <TextField
        label="Estado (UF)"
        autoComplete="address-level1"
        autoCapitalize="characters"
        placeholder="PR"
        maxLength={2}
        {...field('state')}
        onChange={(e) => onChange({ state: e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase() })}
      />
    </>
  )
}
