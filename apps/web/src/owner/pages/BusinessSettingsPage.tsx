import { Camera, ImageIcon, Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../../components/Button'
import { SelectField, TextAreaField } from '../../components/fields'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { SavedMessage } from '../../components/SavedMessage'
import { Switch } from '../../components/Switch'
import { TextField } from '../../components/TextField'
import { ApiError } from '../../lib/api'
import { PHONE_TYPE_LABEL, type PhoneType } from '../../lib/contacts'
import { BRAZILIAN_STATES, formatSlug, formatZipCode } from '../../lib/format'
import { resizeImage } from '../../lib/image'
import { formatPhone } from '../../lib/phone'
import { checkFields, formatTaxId, isValidTaxId, TAX_ID_INVALID } from '../../lib/documents'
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

type ContactForm = { phone: string; type: PhoneType; whatsapp: boolean }

const emptyContact = (): ContactForm => ({ phone: '', type: 'MOBILE', whatsapp: false })

function toFormValues(e: Establishment) {
  return {
    name: e.name,
    slug: e.slug,
    description: e.description ?? '',
    address: e.address ?? '',
    city: e.city ?? '',
    state: e.state ?? '',
    zipCode: e.zipCode ? formatZipCode(e.zipCode) : '',
    instagram: e.instagram ? `@${e.instagram}` : '',
    facebook: e.facebook ?? '',
    tiktok: e.tiktok ? `@${e.tiktok}` : '',
    website: e.website ?? '',
    taxId: e.taxId ? formatTaxId(e.taxId) : '',
  }
}

type FormValues = ReturnType<typeof toFormValues>

/** Start with one empty number to fill in, when there is none yet. */
function toContactForms(e: Establishment): ContactForm[] {
  return e.contacts.length
    ? e.contacts.map((c) => ({ phone: formatPhone(c.phone), type: c.type, whatsapp: c.whatsapp }))
    : [emptyContact()]
}

const MAX_CONTACTS = 2

function BusinessForm({ establishment }: { establishment: Establishment }) {
  const update = useUpdateEstablishment()
  const [values, setValues] = useState(() => toFormValues(establishment))
  const [contacts, setContacts] = useState(() => toContactForms(establishment))
  const [savedAt, setSavedAt] = useState<number | null>(null)

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    checkFields({ taxId: !isValidTaxId(values.taxId) && TAX_ID_INVALID })
    const { establishment: saved } = await update.mutateAsync({
      ...values,
      // Numbers left blank are simply not saved
      contacts: contacts.filter((c) => c.phone.trim()),
    })
    setValues(toFormValues(saved)) // shows the values as the API saved them
    setContacts(toContactForms(saved))
    setSavedAt(Date.now())
  })

  function set(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    clearFieldError(field)
  }

  function clearContactErrors() {
    clearFieldError('contacts')
    for (let i = 0; i < MAX_CONTACTS; i++) {
      clearFieldError(`contacts.${i}.phone`)
      clearFieldError(`contacts.${i}.type`)
    }
  }

  function setContact(index: number, changes: Partial<ContactForm>) {
    setContacts((current) => current.map((c, i) => (i === index ? { ...c, ...changes } : c)))
    clearContactErrors()
  }

  function removeContact(index: number) {
    setContacts((current) => current.filter((_, i) => i !== index))
    clearContactErrors()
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

      <div>
        <TextField
          label="CPF ou CNPJ (opcional)"
          inputMode="text"
          autoCapitalize="characters"
          placeholder="000.000.000-00 ou 00.000.000/0000-00"
          value={values.taxId}
          onChange={(e) => set('taxId', formatTaxId(e.target.value))}
          error={fieldErrors.taxId}
        />
        <p className="mt-1.5 text-sm text-zinc-500">Não aparece na sua página.</p>
      </div>

      <h2 className="pt-4 text-lg font-semibold text-zinc-900">Contatos</h2>
      <p className="-mt-2 text-sm text-zinc-500">Até {MAX_CONTACTS} números. Eles aparecem na sua página.</p>

      {contacts.map((contact, i) => (
        <ContactEditor
          key={i}
          index={i}
          contact={contact}
          onChange={(changes) => setContact(i, changes)}
          onRemove={() => removeContact(i)}
          phoneError={fieldErrors[`contacts.${i}.phone`]}
          typeError={fieldErrors[`contacts.${i}.type`]}
        />
      ))}
      {fieldErrors.contacts && <p className="text-sm text-red-600">{fieldErrors.contacts}</p>}

      {contacts.length < MAX_CONTACTS && (
        <button
          type="button"
          onClick={() => setContacts((current) => [...current, emptyContact()])}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold text-zinc-900 hover:bg-zinc-100"
        >
          <Plus className="size-4" aria-hidden />
          {contacts.length === 0 ? 'Adicionar número' : 'Adicionar outro número'}
        </button>
      )}

      <h2 className="pt-4 text-lg font-semibold text-zinc-900">Redes sociais</h2>
      <p className="-mt-2 text-sm text-zinc-500">Opcional. Pode colar o link do perfil ou só o usuário.</p>

      <TextField
        label="Instagram"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="@barbeariadoze"
        value={values.instagram}
        onChange={(e) => set('instagram', e.target.value)}
        error={fieldErrors.instagram}
      />
      <TextField
        label="Facebook"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="facebook.com/barbeariadoze"
        value={values.facebook}
        onChange={(e) => set('facebook', e.target.value)}
        error={fieldErrors.facebook}
      />
      <TextField
        label="TikTok"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="@barbeariadoze"
        value={values.tiktok}
        onChange={(e) => set('tiktok', e.target.value)}
        error={fieldErrors.tiktok}
      />
      <TextField
        label="Site"
        type="url"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="barbeariadoze.com.br"
        value={values.website}
        onChange={(e) => set('website', e.target.value)}
        error={fieldErrors.website}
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

// ─── One phone number ────────────────────────────────────

type ContactEditorProps = {
  index: number
  contact: ContactForm
  onChange: (changes: Partial<ContactForm>) => void
  onRemove: () => void
  phoneError?: string
  typeError?: string
}

function ContactEditor({ index, contact, onChange, onRemove, phoneError, typeError }: ContactEditorProps) {
  const label = `Número ${index + 1}`

  return (
    <div role="group" aria-label={label} className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-zinc-200">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-zinc-800">{label}</p>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remover ${label.toLowerCase()}`}
          className="-my-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-zinc-500 hover:bg-zinc-100 hover:text-red-600"
        >
          <Trash2 className="size-4" aria-hidden />
          Remover
        </button>
      </div>

      {/* Fixo / Celular */}
      <div role="radiogroup" aria-label={`Tipo do ${label.toLowerCase()}`} className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1">
        {(['LANDLINE', 'MOBILE'] as const).map((type) => (
          <button
            key={type}
            type="button"
            role="radio"
            aria-checked={contact.type === type}
            onClick={() => onChange({ type })}
            className={`h-9 rounded-lg text-sm font-semibold transition ${
              contact.type === type ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800'
            }`}
          >
            {PHONE_TYPE_LABEL[type]}
          </button>
        ))}
      </div>
      {typeError && <p className="text-sm text-red-600">{typeError}</p>}

      <TextField
        label={contact.type === 'MOBILE' ? 'Celular' : 'Telefone fixo'}
        type="tel"
        inputMode="tel"
        placeholder={contact.type === 'MOBILE' ? '(41) 99999-0000' : '(41) 3333-4444'}
        value={contact.phone}
        onChange={(e) => onChange({ phone: formatPhone(e.target.value) })}
        error={phoneError}
      />

      {/* Fixo or celular: WhatsApp Business also works on a landline */}
      <label className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-zinc-800">Também é WhatsApp</span>
        <Switch
          checked={contact.whatsapp}
          onChange={(whatsapp) => onChange({ whatsapp })}
          label={`${label} também é WhatsApp`}
        />
      </label>
    </div>
  )
}
