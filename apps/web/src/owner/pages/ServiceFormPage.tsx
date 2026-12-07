import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../../components/Button'
import { SelectField, TextAreaField } from '../../components/fields'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { TextField } from '../../components/TextField'
import { formatDuration, formatPrice, parsePriceInput } from '../../lib/format'
import { useFormSubmit } from '../../lib/use-form-submit'
import { ActiveField, DeleteSection, NotFound } from '../ItemParts'
import { useSaveItem, useServices, type Service } from '../queries'

const LIST = '/painel/servicos'

/** 5 min up to 5 hours, in steps of 5 minutes. */
const DURATIONS = Array.from({ length: 60 }, (_, i) => (i + 1) * 5)

/** New service (/painel/servicos/novo) or editing one (/painel/servicos/:id). */
export function ServiceFormPage() {
  const { id } = useParams()
  const isNew = !id
  const { data, isPending, error, refetch } = useServices()
  const service = data?.services.find((s) => s.id === id)

  return (
    <>
      <PageHeader title={isNew ? 'Novo serviço' : 'Editar serviço'} backTo={LIST} />
      {isNew ? (
        <ServiceForm />
      ) : isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : !service ? (
        <NotFound text="Serviço não encontrado." backTo={LIST} />
      ) : (
        <>
          <ServiceForm service={service} />
          <DeleteSection kind="services" id={service.id} name={service.name} label="Excluir serviço" backTo={LIST} />
        </>
      )}
    </>
  )
}

function ServiceForm({ service }: { service?: Service }) {
  const save = useSaveItem('services')
  const navigate = useNavigate()

  const [name, setName] = useState(service?.name ?? '')
  const [description, setDescription] = useState(service?.description ?? '')
  const [priceCents, setPriceCents] = useState<number | null>(service?.priceCents ?? null)
  const [durationMinutes, setDurationMinutes] = useState(service?.durationMinutes ?? 30)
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
        ...(service && { active }),
      },
    })
    navigate(LIST)
  })

  // A duration saved outside the 5-minute steps still shows up in the list
  const durations = DURATIONS.includes(durationMinutes)
    ? DURATIONS
    : [...DURATIONS, durationMinutes].sort((a, b) => a - b)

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
            setDurationMinutes(Number(e.target.value))
            clearFieldError('durationMinutes')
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

      {service && (
        <ActiveField
          checked={active}
          onChange={setActive}
          help="Desativado, o serviço não aparece para os clientes."
        />
      )}

      {service && service.professionalCount === 0 && service.active && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Nenhum profissional faz este serviço ainda, então os clientes não conseguem agendá-lo.{' '}
          <Link to="/painel/equipe" className="font-semibold underline">
            Ir para a Equipe
          </Link>
        </p>
      )}

      <div className="pt-2">
        <Button type="submit" loading={submitting}>
          {service ? 'Salvar alterações' : 'Cadastrar serviço'}
        </Button>
      </div>
    </form>
  )
}
