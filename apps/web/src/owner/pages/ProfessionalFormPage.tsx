import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Button } from '../../components/Button'
import { CheckRow } from '../../components/CheckRow'
import { FormAlert } from '../../components/FormAlert'
import { PhotoPicker } from '../../components/PhotoPicker'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { TextField } from '../../components/TextField'
import { formatDuration } from '../../lib/format'
import { formatPhone } from '../../lib/phone'
import { useFormSubmit } from '../../lib/use-form-submit'
import { ActiveField, DeleteSection, NotFound } from '../ItemParts'
import {
  useProfessionalPhoto,
  useProfessionals,
  useSaveItem,
  useServices,
  type Professional,
  type Service,
} from '../queries'

const LIST = '/painel/equipe'

/** New professional (/painel/equipe/novo) or editing one (/painel/equipe/:id). */
export function ProfessionalFormPage() {
  const { id } = useParams()
  const isNew = !id
  const professionals = useProfessionals()
  const services = useServices() // the checkboxes of "which services they do"
  const professional = professionals.data?.professionals.find((p) => p.id === id)

  const failed = services.error ?? (isNew ? null : professionals.error)
  const loading = services.isPending || (!isNew && professionals.isPending)

  return (
    <>
      <PageHeader title={isNew ? 'Novo profissional' : 'Editar profissional'} backTo={LIST} />
      {failed ? (
        <ErrorBlock
          error={failed}
          onRetry={() => {
            services.refetch()
            professionals.refetch()
          }}
        />
      ) : loading ? (
        <LoadingBlock />
      ) : isNew ? (
        <ProfessionalForm services={services.data!.services} />
      ) : !professional ? (
        <NotFound text="Profissional não encontrado." backTo={LIST} />
      ) : (
        <>
          <ProfessionalForm professional={professional} services={services.data!.services} />
          <DeleteSection
            kind="professionals"
            id={professional.id}
            name={professional.name}
            label="Excluir profissional"
            backTo={LIST}
          />
        </>
      )}
    </>
  )
}

type FormProps = { professional?: Professional; services: Service[] }

function ProfessionalForm({ professional, services }: FormProps) {
  const save = useSaveItem('professionals')
  const navigate = useNavigate()

  const [name, setName] = useState(professional?.name ?? '')
  const [phone, setPhone] = useState(professional?.phone ? formatPhone(professional.phone) : '')
  const [serviceIds, setServiceIds] = useState<string[]>(professional?.services.map((s) => s.id) ?? [])
  const [active, setActive] = useState(professional?.active ?? true)
  const photo = useProfessionalPhoto()
  // New professional: the photo waits here (and shows as a preview) until they are created
  const [pendingPhoto, setPendingPhoto] = useState<Blob | null>(null)
  const preview = usePreviewUrl(pendingPhoto)
  // Came here because the photo of a just-created professional failed to send
  const [photoFailed, setPhotoFailed] = useState(
    Boolean((useLocation().state as { photoFailed?: boolean } | null)?.photoFailed),
  )

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    const saved = await save.mutateAsync({
      id: professional?.id,
      data: { name, phone, serviceIds, ...(professional && { active }) },
    })
    const createdId = saved.professional?.id
    if (!professional && pendingPhoto && createdId) {
      try {
        await photo.mutateAsync({ id: createdId, image: pendingPhoto })
      } catch {
        // The professional exists already: open their page (not the form again,
        // or a second submit would create them twice) and ask to try the photo again
        navigate(`${LIST}/${createdId}`, { replace: true, state: { photoFailed: true } })
        return
      }
    }
    navigate(LIST)
  })

  // Deactivated services only show up if this professional already has them
  const options = services.filter((s) => s.active || serviceIds.includes(s.id))
  const allChecked = options.length > 0 && options.every((s) => serviceIds.includes(s.id))

  function toggle(id: string) {
    setServiceIds((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]))
    clearFieldError('serviceIds')
  }

  function toggleAll() {
    setServiceIds(allChecked ? [] : options.map((s) => s.id))
    clearFieldError('serviceIds')
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormAlert message={formError} />
      {photoFailed && (
        <FormAlert message="Profissional cadastrado, mas a foto não foi enviada. Tente adicionar a foto de novo." />
      )}

      {professional ? (
        <PhotoPicker
          name={name || professional.name}
          url={professional.avatarUrl}
          onPick={async (image) => {
            await photo.mutateAsync({ id: professional.id, image })
            setPhotoFailed(false)
          }}
          onRemove={() => photo.mutateAsync({ id: professional.id, image: null })}
        />
      ) : (
        <PhotoPicker
          name={name}
          url={preview}
          onPick={async (image) => setPendingPhoto(image)}
          onRemove={async () => setPendingPhoto(null)}
          busy={submitting && Boolean(pendingPhoto)}
        />
      )}

      <TextField
        label="Nome"
        placeholder="Ex.: João"
        autoComplete="off"
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          clearFieldError('name')
        }}
        error={fieldErrors.name}
      />

      <TextField
        label="Celular (opcional)"
        type="tel"
        inputMode="tel"
        placeholder="(41) 99999-0000"
        value={phone}
        onChange={(e) => {
          setPhone(formatPhone(e.target.value))
          clearFieldError('phone')
        }}
        error={fieldErrors.phone}
      />

      <fieldset>
        <div className="mb-1.5 flex items-center justify-between">
          <legend className="text-sm font-medium text-zinc-800">Serviços que faz</legend>
          {options.length > 1 && (
            <button
              type="button"
              onClick={toggleAll}
              className="rounded-lg px-2 py-1 text-sm font-semibold text-zinc-700 hover:bg-zinc-100"
            >
              {allChecked ? 'Desmarcar todos' : 'Marcar todos'}
            </button>
          )}
        </div>

        {options.length === 0 ? (
          <p className="rounded-xl bg-zinc-100 px-4 py-3 text-sm text-zinc-700">
            Você ainda não tem serviços.{' '}
            <Link to="/painel/servicos/novo" className="font-semibold underline">
              Cadastre um serviço
            </Link>{' '}
            e depois volte aqui para marcar.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200">
            {options.map((service) => {
              const checked = serviceIds.includes(service.id)
              return (
                <li key={service.id}>
                  <CheckRow
                    checked={checked}
                    onChange={() => toggle(service.id)}
                    label={
                      <>
                        {service.name}
                        {!service.active && <span className="text-zinc-500"> (desativado)</span>}
                      </>
                    }
                    detail={formatDuration(service.durationMinutes)}
                  />
                </li>
              )
            })}
          </ul>
        )}
        {fieldErrors.serviceIds && <p className="mt-1.5 text-sm text-red-600">{fieldErrors.serviceIds}</p>}
      </fieldset>

      {professional && (
        <ActiveField
          checked={active}
          onChange={setActive}
          help="Desativado, não recebe novos agendamentos."
        />
      )}

      <div className="pt-2">
        <Button type="submit" loading={submitting}>
          {professional ? 'Salvar alterações' : 'Cadastrar profissional'}
        </Button>
      </div>
    </form>
  )
}

/** A temporary address to show a photo that hasn't been sent yet. */
function usePreviewUrl(image: Blob | null) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!image) {
      setUrl(null)
      return
    }
    const objectUrl = URL.createObjectURL(image)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [image])
  return url
}
