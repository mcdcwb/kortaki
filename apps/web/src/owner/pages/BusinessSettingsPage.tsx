import { Camera, ImageIcon, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { Button } from '../../components/Button'
import { AddressFields } from '../../components/AddressFields'
import { EstablishmentTypeField } from '../../components/EstablishmentTypeField'
import { MapView, type LatLng, type MapViewHandle } from '../../components/map/MapView'
import { TextAreaField } from '../../components/fields'
import { IncompleteAddressNotice } from '../IncompleteAddressNotice'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { SavedMessage } from '../../components/SavedMessage'
import { Switch } from '../../components/Switch'
import { TextField } from '../../components/TextField'
import { ApiError } from '../../lib/api'
import { PHONE_TYPE_LABEL, type PhoneType } from '../../lib/contacts'
import { addressErrors, isAddressComplete, pickAddress, placeToAddressForm } from '../../lib/address'
import { formatSlug } from '../../lib/format'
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
  type GeocodingOutcome,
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
    <div className="absolute inset-0 flex items-center justify-center bg-card/60">
      <div className="size-7 animate-spin rounded-full border-4 border-line border-t-zinc-900" />
    </div>
  )
}

function ImagesSection({ establishment }: { establishment: Establishment }) {
  const logo = useImageField('logo')
  const cover = useImageField('cover')
  const error = logo.error ?? cover.error

  const removeButton = 'inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-ink-faint hover:bg-muted hover:text-danger'

  return (
    <section className="mb-8">
      {logo.input}
      {cover.input}

      {/* Cover */}
      <div className="relative aspect-[16/7] overflow-hidden rounded-2xl bg-strong">
        {establishment.coverUrl ? (
          <img src={establishment.coverUrl} alt="Foto de capa" className="size-full object-cover" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center text-ink-faint">
            <ImageIcon className="size-8" aria-hidden />
            <span className="mt-1 text-sm">Sem foto de capa</span>
          </div>
        )}
        {cover.busy && <Spinner />}
        <button
          type="button"
          onClick={cover.pick}
          disabled={cover.busy}
          className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-card/90 px-3 py-1.5 text-sm font-semibold text-ink shadow-sm hover:bg-card"
        >
          <Camera className="size-4" aria-hidden />
          {establishment.coverUrl ? 'Trocar capa' : 'Adicionar capa'}
        </button>
      </div>

      {/* Logo, over the bottom of the cover */}
      <div className="-mt-12 ml-4 flex items-end gap-3">
        <div className="relative">
          <div className="relative size-24 overflow-hidden rounded-full bg-muted ring-4 ring-page">
            {establishment.logoUrl ? (
              <img src={establishment.logoUrl} alt="Logo" className="size-full object-cover" />
            ) : (
              <div className="flex size-full items-center justify-center text-3xl font-semibold text-ink-subtle">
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
            className="absolute right-0 bottom-0 flex size-9 items-center justify-center rounded-full bg-accent text-on-accent ring-4 ring-page hover:bg-accent-hover"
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
    type: e.type ?? ('' as const),
    slug: e.slug,
    description: e.description ?? '',
    ...placeToAddressForm(e),
    instagram: e.instagram ? `@${e.instagram}` : '',
    facebook: e.facebook ?? '',
    tiktok: e.tiktok ? `@${e.tiktok}` : '',
    website: e.website ?? '',
    taxId: e.taxId ? formatTaxId(e.taxId) : '',
  }
}

type FormValues = ReturnType<typeof toFormValues>

const positionOf = (e: Establishment): LatLng | null =>
  e.latitude !== null && e.longitude !== null ? { latitude: e.latitude, longitude: e.longitude } : null

/** Start with one empty number to fill in, when there is none yet. */
function toContactForms(e: Establishment): ContactForm[] {
  return e.contacts.length
    ? e.contacts.map((c) => ({ phone: formatPhone(c.phone), type: c.type, whatsapp: c.whatsapp }))
    : [emptyContact()]
}

const MAX_CONTACTS = 2

function BusinessForm({ establishment }: { establishment: Establishment }) {
  const update = useUpdateEstablishment()
  const { hash } = useLocation()

  // The notices in Ajustes open this page at the address, the type or the map
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])
  const [values, setValues] = useState(() => toFormValues(establishment))
  const [contacts, setContacts] = useState(() => toContactForms(establishment))
  const [savedAt, setSavedAt] = useState<number | null>(null)
  // Pin on the map: sent only when the owner moved it (otherwise the API uses the address)
  const [pin, setPin] = useState(() => positionOf(establishment))
  const [pinMoved, setPinMoved] = useState(false)
  const [geocoding, setGeocoding] = useState<GeocodingOutcome>(null)
  const mapRef = useRef<MapViewHandle>(null)

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    // Same rules as the API: the business's address is required (the complement isn't)
    checkFields({
      type: !values.type && 'Escolha o tipo do negócio',
      taxId: !isValidTaxId(values.taxId) && TAX_ID_INVALID,
      ...addressErrors(pickAddress(values), { required: true }),
    })
    const { type, ...rest } = values
    const { establishment: saved, geocoding: outcome } = await update.mutateAsync({
      ...rest,
      ...(type && { type }),
      ...(pinMoved && pin && pin),
      // Numbers left blank are simply not saved
      contacts: contacts.filter((c) => c.phone.trim()),
    })
    setValues(toFormValues(saved)) // shows the values as the API saved them
    setContacts(toContactForms(saved))
    const position = positionOf(saved)
    setPin(position)
    setPinMoved(false)
    setGeocoding(outcome)
    if (outcome === 'found' && position) mapRef.current?.centerOn(position, 17)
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

      <div id="tipo" className="scroll-mt-6">
        <EstablishmentTypeField value={values.type} onChange={(type) => set('type', type)} error={fieldErrors.type} />
      </div>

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
        <p className="mt-1.5 text-sm text-ink-faint">Não aparece na sua página.</p>
      </div>

      <h2 className="pt-4 text-lg font-semibold text-ink">Contatos</h2>
      <p className="-mt-2 text-sm text-ink-faint">Até {MAX_CONTACTS} números. Eles aparecem na sua página.</p>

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
      {fieldErrors.contacts && <p className="text-sm text-danger">{fieldErrors.contacts}</p>}

      {contacts.length < MAX_CONTACTS && (
        <button
          type="button"
          onClick={() => setContacts((current) => [...current, emptyContact()])}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold text-ink hover:bg-muted"
        >
          <Plus className="size-4" aria-hidden />
          {contacts.length === 0 ? 'Adicionar número' : 'Adicionar outro número'}
        </button>
      )}

      <h2 className="pt-4 text-lg font-semibold text-ink">Redes sociais</h2>
      <p className="-mt-2 text-sm text-ink-faint">Opcional. Pode colar o link do perfil ou só o usuário.</p>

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

      <h2 id="endereco" className="scroll-mt-6 pt-4 text-lg font-semibold text-ink">
        Endereço
      </h2>
      {!isAddressComplete(establishment) && <IncompleteAddressNotice />}

      <AddressFields
        values={pickAddress(values)}
        onChange={(changes) => {
          setValues((current) => ({ ...current, ...changes }))
          for (const field of Object.keys(changes)) clearFieldError(field)
        }}
        errors={fieldErrors}
      />

      <h2 id="mapa" className="scroll-mt-6 pt-4 text-lg font-semibold text-ink">
        Posição no mapa
      </h2>
      <p className="-mt-2 text-sm text-ink-faint">
        É por ela que os clientes acham você na busca. Arraste o pino (ou toque no mapa) para ajustar.
      </p>
      <MapView
        ref={mapRef}
        label="Mapa com a posição do estabelecimento"
        editablePin={pin}
        onEditablePinMove={(position) => {
          setPin(position)
          setPinMoved(true)
          setGeocoding(null)
        }}
        className="h-64 overflow-hidden rounded-2xl ring-1 ring-line"
      />
      <MapStatus pin={pin} pinMoved={pinMoved} geocoding={geocoding} />

      <h2 className="pt-4 text-lg font-semibold text-ink">Link de agendamento</h2>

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
        <p className="mt-1.5 text-sm break-all text-ink-faint">
          {origin}/<span className="font-medium text-ink">{values.slug}</span>
        </p>
        {slugChanged && (
          <p className="mt-2 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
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

// ─── What happened to the pin ────────────────────────────

function MapStatus({ pin, pinMoved, geocoding }: { pin: LatLng | null; pinMoved: boolean; geocoding: GeocodingOutcome }) {
  const notice = (text: ReactNode) => (
    <p role="status" className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn ring-1 ring-warn-line">
      {text}
    </p>
  )

  if (pinMoved) return <p className="text-sm text-ink-faint">Posição alterada. Toque em "Salvar alterações" para guardar.</p>
  if (geocoding === 'not_found') {
    return notice('Não achamos esse endereço no mapa. Toque no mapa ou arraste o pino até o local certo e salve de novo.')
  }
  if (geocoding === 'error') {
    return notice('Não deu para localizar o endereço agora. Marque no mapa e salve, ou tente salvar de novo mais tarde.')
  }
  if (geocoding === 'found') {
    return <p className="text-sm text-ok">Posição atualizada pelo endereço. Confira o pino e arraste se precisar.</p>
  }
  if (!pin) {
    return notice('Seu estabelecimento ainda não está no mapa. Salve o endereço ou toque no mapa para marcar o local.')
  }
  return null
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
    <div role="group" aria-label={label} className="space-y-3 rounded-2xl bg-card p-4 ring-1 ring-line">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-ink">{label}</p>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remover ${label.toLowerCase()}`}
          className="-my-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-ink-faint hover:bg-muted hover:text-danger"
        >
          <Trash2 className="size-4" aria-hidden />
          Remover
        </button>
      </div>

      {/* Fixo / Celular */}
      <div role="radiogroup" aria-label={`Tipo do ${label.toLowerCase()}`} className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
        {(['LANDLINE', 'MOBILE'] as const).map((type) => (
          <button
            key={type}
            type="button"
            role="radio"
            aria-checked={contact.type === type}
            onClick={() => onChange({ type })}
            className={`h-9 rounded-lg text-sm font-semibold transition ${
              contact.type === type ? 'bg-card text-ink shadow-sm dark:bg-strong' : 'text-ink-faint hover:text-ink'
            }`}
          >
            {PHONE_TYPE_LABEL[type]}
          </button>
        ))}
      </div>
      {typeError && <p className="text-sm text-danger">{typeError}</p>}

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
        <span className="text-sm font-medium text-ink">Também é WhatsApp</span>
        <Switch
          checked={contact.whatsapp}
          onChange={(whatsapp) => onChange({ whatsapp })}
          label={`${label} também é WhatsApp`}
        />
      </label>
    </div>
  )
}
