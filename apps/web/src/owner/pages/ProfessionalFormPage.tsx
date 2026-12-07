import { Check } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../../components/Button'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { TextField } from '../../components/TextField'
import { formatDuration } from '../../lib/format'
import { formatPhone } from '../../lib/phone'
import { useFormSubmit } from '../../lib/use-form-submit'
import { ActiveField, DeleteSection, NotFound } from '../ItemParts'
import { useProfessionals, useSaveItem, useServices, type Professional, type Service } from '../queries'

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

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    await save.mutateAsync({
      id: professional?.id,
      data: { name, phone, serviceIds, ...(professional && { active }) },
    })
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
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-zinc-50">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(service.id)}
                      className="peer sr-only"
                    />
                    <span
                      className={`flex size-6 shrink-0 items-center justify-center rounded-md border-2 transition peer-focus-visible:ring-2 peer-focus-visible:ring-zinc-400 ${
                        checked ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-300 bg-white'
                      }`}
                      aria-hidden
                    >
                      {checked && <Check className="size-4" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-zinc-900">
                        {service.name}
                        {!service.active && <span className="text-zinc-500"> (desativado)</span>}
                      </span>
                      <span className="block text-sm text-zinc-500">{formatDuration(service.durationMinutes)}</span>
                    </span>
                  </label>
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
