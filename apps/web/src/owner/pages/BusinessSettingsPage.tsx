import { Camera, ImageIcon, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../../components/Button'
import { SelectField, TextAreaField } from '../../components/fields'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { SavedMessage } from '../../components/SavedMessage'
import { TextField } from '../../components/TextField'
import { ApiError } from '../../lib/api'
import { BRAZILIAN_STATES, formatSlug, formatZipCode } from '../../lib/format'
import { resizeImage } from '../../lib/image'
import { formatPhone } from '../../lib/phone'
import { useFormSubmit } from '../../lib/use-form-submit'
import {
  useEstablishment,
  useRemoveImage,
  useUpdateEstablishment,
  useUploadImage,
  type Establishment,
  type ImageKind,
} from '../queries'

export function BusinessSettingsPage() {
  const { data, isPending, error, refetch } = useEstablishment()

  return (
    <>
      <PageHeader title="Dados do negócio" backTo="/painel/ajustes" />
      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : (
        <>
          <ImagesSection establishment={data.establishment} />
          <BusinessForm establishment={data.establishment} />
        </>
      )}
    </>
  )
}

// ─── Logo and cover ──────────────────────────────────────

/** Max size (in pixels) of each image after shrinking on the phone. */
const MAX_SIZE: Record<ImageKind, number> = { logo: 512, cover: 1600 }

function useImageField(kind: ImageKind) {
  const upload = useUploadImage(kind)
  const remove = useRemoveImage(kind)
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)

  async function handleFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setPreparing(true)
    try {
      const image = await resizeImage(file, MAX_SIZE[kind])
      await upload.mutateAsync(image)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar a imagem.')
    } finally {
      setPreparing(false)
      if (inputRef.current) inputRef.current.value = '' // allows picking the same file again
    }
  }

  async function handleRemove() {
    setError(null)
    try {
      await remove.mutateAsync()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível remover a imagem.')
    }
  }

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept="image/*"
      className="hidden"
      onChange={(e) => handleFile(e.target.files?.[0])}
    />
  )

  return {
    input,
    pick: () => inputRef.current?.click(),
    remove: handleRemove,
    busy: preparing || upload.isPending || remove.isPending,
    error,
  }
}

function Spinner() {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-white/60">
      <div className="size-7 animate-spin rounded-full border-4 border-zinc-200 border-t-zinc-900" />
    </div>
  )
}

function ImagesSection({ establishment }: { establishment: Establishment }) {
  const logo = useImageField('logo')
  const cover = useImageField('cover')
  const error = logo.error ?? cover.error

  const removeButton = 'inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-zinc-500 hover:bg-zinc-100 hover:text-red-600'

  return (
    <section className="mb-8">
      {logo.input}
      {cover.input}

      {/* Cover */}
      <div className="relative aspect-[16/7] overflow-hidden rounded-2xl bg-zinc-200">
        {establishment.coverUrl ? (
          <img src={establishment.coverUrl} alt="Foto de capa" className="size-full object-cover" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center text-zinc-500">
            <ImageIcon className="size-8" aria-hidden />
            <span className="mt-1 text-sm">Sem foto de capa</span>
          </div>
        )}
        {cover.busy && <Spinner />}
        <button
          type="button"
          onClick={cover.pick}
          disabled={cover.busy}
          className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-sm font-semibold text-zinc-900 shadow-sm hover:bg-white"
        >
          <Camera className="size-4" aria-hidden />
          {establishment.coverUrl ? 'Trocar capa' : 'Adicionar capa'}
        </button>
      </div>

      {/* Logo, over the bottom of the cover */}
      <div className="-mt-12 ml-4 flex items-end gap-3">
        <div className="relative">
          <div className="relative size-24 overflow-hidden rounded-full bg-zinc-100 ring-4 ring-zinc-50">
            {establishment.logoUrl ? (
              <img src={establishment.logoUrl} alt="Logo" className="size-full object-cover" />
            ) : (
              <div className="flex size-full items-center justify-center text-3xl font-semibold text-zinc-400">
                {establishment.name.charAt(0).toUpperCase()}
              </div>
            )}
            {logo.busy && <Spinner />}
          </div>
          <button
            type="button"
            onClick={logo.pick}
            disabled={logo.busy}
            aria-label={establishment.logoUrl ? 'Trocar logo' : 'Adicionar logo'}
            className="absolute right-0 bottom-0 flex size-9 items-center justify-center rounded-full bg-zinc-900 text-white ring-4 ring-zinc-50 hover:bg-zinc-800"
          >
            <Camera className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap gap-x-2">
        {establishment.logoUrl && (
          <button type="button" onClick={logo.remove} disabled={logo.busy} className={removeButton}>
            <Trash2 className="size-4" aria-hidden />
            Remover logo
          </button>
        )}
        {establishment.coverUrl && (
          <button type="button" onClick={cover.remove} disabled={cover.busy} className={removeButton}>
            <Trash2 className="size-4" aria-hidden />
            Remover capa
          </button>
        )}
      </div>

      {error && (
        <div className="mt-3">
          <FormAlert message={error} />
        </div>
      )}
    </section>
  )
}

// ─── Text fields ─────────────────────────────────────────

function toFormValues(e: Establishment) {
  return {
    name: e.name,
    slug: e.slug,
    description: e.description ?? '',
    phone: e.phone ? formatPhone(e.phone) : '',
    address: e.address ?? '',
    city: e.city ?? '',
    state: e.state ?? '',
    zipCode: e.zipCode ? formatZipCode(e.zipCode) : '',
  }
}

type FormValues = ReturnType<typeof toFormValues>

function BusinessForm({ establishment }: { establishment: Establishment }) {
  const update = useUpdateEstablishment()
  const [values, setValues] = useState(() => toFormValues(establishment))
  const [savedAt, setSavedAt] = useState<number | null>(null)

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    const { establishment: saved } = await update.mutateAsync(values)
    setValues(toFormValues(saved)) // shows the values as the API saved them
    setSavedAt(Date.now())
  })

  function set(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    clearFieldError(field)
  }

  const slugChanged = values.slug !== establishment.slug
  const origin = window.location.host

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormAlert message={formError} />

      <TextField
        label="Nome do negócio"
        value={values.name}
        onChange={(e) => set('name', e.target.value)}
        error={fieldErrors.name}
      />

      <TextAreaField
        label="Descrição"
        placeholder="Conte um pouco sobre o seu negócio"
        maxLength={500}
        value={values.description}
        onChange={(e) => set('description', e.target.value)}
        error={fieldErrors.description}
        hint={`${values.description.length}/500`}
      />

      <TextField
        label="Telefone"
        type="tel"
        inputMode="tel"
        placeholder="(41) 3333-4444"
        value={values.phone}
        onChange={(e) => set('phone', formatPhone(e.target.value))}
        error={fieldErrors.phone}
      />

      <h2 className="pt-4 text-lg font-semibold text-zinc-900">Endereço</h2>

      <TextField
        label="CEP"
        inputMode="numeric"
        autoComplete="postal-code"
        placeholder="80000-000"
        value={values.zipCode}
        onChange={(e) => set('zipCode', formatZipCode(e.target.value))}
        error={fieldErrors.zipCode}
      />

      <TextField
        label="Rua, número e complemento"
        autoComplete="street-address"
        placeholder="Rua das Flores, 100 - Sala 2"
        value={values.address}
        onChange={(e) => set('address', e.target.value)}
        error={fieldErrors.address}
      />

      <div className="grid grid-cols-[1fr_6.5rem] gap-3">
        <TextField
          label="Cidade"
          autoComplete="address-level2"
          value={values.city}
          onChange={(e) => set('city', e.target.value)}
          error={fieldErrors.city}
        />
        <SelectField
          label="UF"
          value={values.state}
          onChange={(e) => set('state', e.target.value)}
          error={fieldErrors.state}
        >
          <option value="">—</option>
          {BRAZILIAN_STATES.map((uf) => (
            <option key={uf} value={uf}>
              {uf}
            </option>
          ))}
        </SelectField>
      </div>

      <h2 className="pt-4 text-lg font-semibold text-zinc-900">Link de agendamento</h2>

      <div>
        <TextField
          label="Seu link"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={values.slug}
          onChange={(e) => set('slug', formatSlug(e.target.value))}
          error={fieldErrors.slug}
        />
        <p className="mt-1.5 text-sm break-all text-zinc-500">
          {origin}/<span className="font-medium text-zinc-800">{values.slug}</span>
        </p>
        {slugChanged && (
          <p className="mt-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Atenção: depois de salvar, o link antigo ({origin}/{establishment.slug}) para de funcionar.
          </p>
        )}
      </div>

      <div className="pt-2">
        <Button type="submit" loading={submitting}>
          Salvar alterações
        </Button>
        <SavedMessage savedAt={savedAt} />
      </div>
    </form>
  )
}
