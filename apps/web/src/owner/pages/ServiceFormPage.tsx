import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../../components/Button'
import { CheckRow } from '../../components/CheckRow'
import { SelectField, TextAreaField } from '../../components/fields'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { TextField } from '../../components/TextField'
import { formatDuration, formatPrice, parsePriceInput } from '../../lib/format'
import { useFormSubmit } from '../../lib/use-form-submit'
import { ActiveField, DeleteSection, NotFound } from '../ItemParts'
import { useProfessionals, useSaveItem, useServices, type Professional, type Service } from '../queries'

const LIST = '/painel/servicos'

/** 5 min up to 5 hours, in steps of 5 minutes. */
const DURATIONS = Array.from({ length: 60 }, (_, i) => (i + 1) * 5)

/** New service (/painel/servicos/novo) or editing one (/painel/servicos/:id). */
export function ServiceFormPage() {
  const { id } = useParams()
  const isNew = !id
  const services = useServices()
  const professionals = useProfessionals() // the check boxes of "who does this service"
  const service = services.data?.services.find((s) => s.id === id)

  const failed = professionals.error ?? (isNew ? null : services.error)
  const loading = professionals.isPending || (!isNew && services.isPending)

  return (
    <>
      <PageHeader title={isNew ? 'Novo serviço' : 'Editar serviço'} backTo={LIST} />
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
        <ServiceForm professionals={professionals.data!.professionals} />
      ) : !service ? (
        <NotFound text="Serviço não encontrado." backTo={LIST} />
      ) : (
        <>
          <ServiceForm service={service} professionals={professionals.data!.professionals} />
          <DeleteSection kind="services" id={service.id} name={service.name} label="Excluir serviço" backTo={LIST} />
        </>
      )}
    </>
  )
}

type FormProps = { service?: Service; professionals: Professional[] }

function ServiceForm({ service, professionals }: FormProps) {
  const save = useSaveItem('services')
  const navigate = useNavigate()

  // Only active professionals are listed. Deactivated ones already linked
  // stay in professionalIds (not shown), so they keep the service if reactivated.
  const team = professionals.filter((p) => p.active)
  // New service: "Todos" comes checked
  const [professionalIds, setProfessionalIds] = useState<string[]>(
    service?.professionalIds ?? team.map((p) => p.id),
  )

  const [name, setName] = useState(service?.name ?? '')
  const [description, setDescription] = useState(service?.description ?? '')
  const [priceCents, setPriceCents] = useState<number | null>(service?.priceCents ?? null)
  const [durationMinutes, setDurationMinutes] = useState(service?.durationMinutes ?? 30)
  const [cleanupMinutes, setCleanupMinutes] = useState(service?.cleanupMinutes ?? 0)
  const [active, setActive] = useState(service?.active ?? true)

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    await save.mutateAsync({
      id: service?.id,
      data: {
        name,
        description,
        // null makes the API answer "Informe o preço"
        priceCents: priceCents as number,
        durationMinutes,
        cleanupMinutes,
        professionalIds,
        ...(service && { active }),
      },
    })
    navigate(LIST)
  })

  // A duration saved outside the 5-minute steps still shows up in the list
  const durations = DURATIONS.includes(durationMinutes)
    ? DURATIONS
    : [...DURATIONS, durationMinutes].sort((a, b) => a - b)
  // Cleanup: from 0 up to the duration, in steps of 5 minutes
  const cleanupSteps = Array.from({ length: Math.floor(durationMinutes / 5) + 1 }, (_, i) => i * 5)
  const cleanups = cleanupSteps.includes(cleanupMinutes)
    ? cleanupSteps
    : [...cleanupSteps, cleanupMinutes].sort((a, b) => a - b)

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormAlert message={formError} />

      <TextField
        label="Nome do serviço"
        placeholder="Ex.: Corte masculino"
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          clearFieldError('name')
        }}
        error={fieldErrors.name}
      />

      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Preço"
          inputMode="numeric"
          placeholder="R$ 0,00"
          value={priceCents === null ? '' : formatPrice(priceCents)}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '')
            setPriceCents(digits ? parsePriceInput(digits) : null)
            clearFieldError('priceCents')
          }}
          error={fieldErrors.priceCents}
        />
        <SelectField
          label="Duração"
          value={durationMinutes}
          onChange={(e) => {
            const minutes = Number(e.target.value)
            setDurationMinutes(minutes)
            // The cleanup is part of the duration: never longer than it
            setCleanupMinutes((current) => Math.min(current, minutes))
            clearFieldError('durationMinutes')
            clearFieldError('cleanupMinutes')
          }}
          error={fieldErrors.durationMinutes}
        >
          {durations.map((minutes) => (
            <option key={minutes} value={minutes}>
              {formatDuration(minutes)}
            </option>
          ))}
        </SelectField>
      </div>
      <p className="-mt-2 text-sm text-zinc-500">
        A duração é o tempo total, incluindo lavar, secar, limpeza etc.
      </p>

      <div>
        <SelectField
          label="Tempo de limpeza/preparo incluído"
          value={cleanupMinutes}
          onChange={(e) => {
            setCleanupMinutes(Number(e.target.value))
            clearFieldError('cleanupMinutes')
          }}
          error={fieldErrors.cleanupMinutes}
        >
          {cleanups.map((minutes) => (
            <option key={minutes} value={minutes}>
              {minutes === 0 ? 'Nenhum' : `${minutes} min`}
            </option>
          ))}
        </SelectField>
        <p className="mt-1.5 text-sm text-zinc-500">
          Parte da duração usada para limpar e preparar para o próximo cliente. Quando o cliente marca vários serviços
          juntos, esse tempo só conta no último.
        </p>
      </div>

      <TextAreaField
        label="Descrição (opcional)"
        placeholder="Ex.: Corte na tesoura ou máquina, com finalização"
        maxLength={300}
        value={description}
        onChange={(e) => {
          setDescription(e.target.value)
          clearFieldError('description')
        }}
        error={fieldErrors.description}
        hint={`${description.length}/300`}
      />

      <ProfessionalsField
        team={team}
        hasAnyProfessional={professionals.length > 0}
        selected={professionalIds}
        onChange={(ids) => {
          setProfessionalIds(ids)
          clearFieldError('professionalIds')
        }}
        error={fieldErrors.professionalIds}
        bookable={active}
      />

      {service && (
        <ActiveField
          checked={active}
          onChange={setActive}
          help="Desativado, o serviço não aparece para os clientes."
        />
      )}

      <div className="pt-2">
        <Button type="submit" loading={submitting}>
          {service ? 'Salvar alterações' : 'Cadastrar serviço'}
        </Button>
      </div>
    </form>
  )
}

type ProfessionalsFieldProps = {
  /** Active professionals (the ones listed) */
  team: Professional[]
  /** False when the owner hasn't registered anyone yet */
  hasAnyProfessional: boolean
  selected: string[]
  onChange: (ids: string[]) => void
  error?: string
  /** The service is active: without anyone checked, clients can't book it */
  bookable: boolean
}

/** "Profissionais que fazem este serviço": "Todos" + one check box per active professional. */
function ProfessionalsField({ team, hasAnyProfessional, selected, onChange, error, bookable }: ProfessionalsFieldProps) {
  const teamIds = team.map((p) => p.id)
  const allChecked = team.length > 0 && teamIds.every((id) => selected.includes(id))
  const noneChecked = !teamIds.some((id) => selected.includes(id))

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
  }

  // Only touches the listed (active) professionals; hidden ones are kept
  function toggleAll() {
    const others = selected.filter((id) => !teamIds.includes(id))
    onChange(allChecked ? others : [...others, ...teamIds])
  }

  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-zinc-800">Profissionais que fazem este serviço</legend>

      {team.length === 0 ? (
        <p className="rounded-xl bg-zinc-100 px-4 py-3 text-sm text-zinc-700">
          {hasAnyProfessional ? 'Todos os profissionais da equipe estão desativados.' : 'Você ainda não cadastrou sua equipe.'}{' '}
          <Link to="/painel/equipe" className="font-semibold underline">
            Ir para a Equipe
          </Link>
        </p>
      ) : (
        <>
          <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200">
            <li>
              <CheckRow checked={allChecked} onChange={toggleAll} label={<span className="font-medium">Todos</span>} />
            </li>
            {team.map((professional) => (
              <li key={professional.id}>
                <CheckRow
                  checked={selected.includes(professional.id)}
                  onChange={() => toggle(professional.id)}
                  label={professional.name}
                />
              </li>
            ))}
          </ul>
          {bookable && noneChecked && (
            <p className="mt-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Sem nenhum profissional marcado, os clientes não conseguem agendar este serviço.
            </p>
          )}
        </>
      )}
      {error && <p className="mt-1.5 text-sm text-red-600">{error}</p>}
    </fieldset>
  )
}
