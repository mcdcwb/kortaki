import { Lock } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { CheckRow } from '../../components/CheckRow'
import { SelectField, TextAreaField } from '../../components/fields'
import { FormAlert } from '../../components/FormAlert'
import { PageHeader } from '../../components/PageHeader'
import { PlanItems } from '../../components/PlanItems'
import { ErrorBlock, LoadingBlock } from '../../components/QueryState'
import { TextField } from '../../components/TextField'
import { formatPrice, parsePriceInput } from '../../lib/format'
import { formatPhone } from '../../lib/phone'
import { useFormSubmit } from '../../lib/use-form-submit'
import { ActiveField, NotFound } from '../ItemParts'
import {
  usePlans,
  usePlanSubscribers,
  useSavePlan,
  useServices,
  type OwnerPlan,
  type PlanInput,
  type Service,
  type Subscriber,
} from '../queries'

const LIST = '/painel/servicos/planos'

/** New plan (/painel/servicos/planos/novo) or editing one (/painel/servicos/planos/:id). */
export function PlanFormPage() {
  const { id } = useParams()
  const isNew = !id
  const plans = usePlans()
  const services = useServices()
  const plan = plans.data?.plans.find((p) => p.id === id)

  const failed = services.error ?? (isNew ? null : plans.error)
  const loading = services.isPending || (!isNew && plans.isPending)

  return (
    <>
      <PageHeader title={isNew ? 'Novo plano' : 'Editar plano'} backTo={LIST} />
      {failed ? (
        <ErrorBlock
          error={failed}
          onRetry={() => {
            plans.refetch()
            services.refetch()
          }}
        />
      ) : loading ? (
        <LoadingBlock />
      ) : !isNew && !plan ? (
        <NotFound text="Plano não encontrado." backTo={LIST} />
      ) : (
        <>
          <PlanForm plan={plan} services={services.data!.services} />
          {plan && <Subscribers planId={plan.id} planPriceCents={plan.priceCents} />}
        </>
      )}
    </>
  )
}

/** One included service while editing: "N por mês" or unlimited (optional weekly limit). */
type ItemDraft = { serviceId: string; mode: 'quantity' | 'unlimited'; quantityPerMonth: number; maxPerWeek: number | null }

const QUANTITIES = Array.from({ length: 30 }, (_, i) => i + 1)
const WEEK_LIMITS = [1, 2, 3, 4, 5, 6, 7]

function toDraft(item: OwnerPlan['items'][number]): ItemDraft {
  return {
    serviceId: item.serviceId,
    mode: item.quantityPerMonth === null ? 'unlimited' : 'quantity',
    quantityPerMonth: item.quantityPerMonth ?? 4,
    maxPerWeek: item.maxPerWeek,
  }
}

function PlanForm({ plan, services }: { plan?: OwnerPlan; services: Service[] }) {
  const save = useSavePlan()
  const navigate = useNavigate()
  const locked = plan?.locked ?? false

  const [name, setName] = useState(plan?.name ?? '')
  const [description, setDescription] = useState(plan?.description ?? '')
  const [priceCents, setPriceCents] = useState<number | null>(plan?.priceCents ?? null)
  // A deleted service can't stay in the plan: it leaves when saving
  const deletedItems = plan?.items.filter((i) => i.serviceDeleted) ?? []
  const [items, setItems] = useState<ItemDraft[]>(plan?.items.filter((i) => !i.serviceDeleted).map(toDraft) ?? [])
  const [active, setActive] = useState(plan?.active ?? true)

  // Active services, plus any already in the plan (even if deactivated since)
  const listed = services.filter((s) => s.active || items.some((i) => i.serviceId === s.id))

  const { handleSubmit, submitting, fieldErrors, formError, clearFieldError } = useFormSubmit(async () => {
    // null makes the API answer "Informe o preço"
    const data: PlanInput = { name, description, priceCents: priceCents as number, ...(plan && { active }) }
    // With subscribers, the services stay as they are (the price can change: current subscribers keep theirs)
    if (!locked) {
      data.items = items.map((i) => ({
        serviceId: i.serviceId,
        quantityPerMonth: i.mode === 'quantity' ? i.quantityPerMonth : null,
        maxPerWeek: i.mode === 'unlimited' ? i.maxPerWeek : null,
      }))
    }
    await save.mutateAsync({ id: plan?.id, data })
    navigate(LIST)
  })

  function toggleService(serviceId: string) {
    clearFieldError('items')
    setItems((current) =>
      current.some((i) => i.serviceId === serviceId)
        ? current.filter((i) => i.serviceId !== serviceId)
        : [...current, { serviceId, mode: 'quantity', quantityPerMonth: 4, maxPerWeek: null }],
    )
  }

  function updateItem(serviceId: string, changes: Partial<ItemDraft>) {
    setItems((current) => current.map((i) => (i.serviceId === serviceId ? { ...i, ...changes } : i)))
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormAlert message={formError} />

      <TextField
        label="Nome do plano"
        placeholder="Ex.: Corte mensal"
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          clearFieldError('name')
        }}
        error={fieldErrors.name}
      />

      <TextAreaField
        label="Descrição (opcional)"
        placeholder="Ex.: Um corte por semana, todo mês"
        maxLength={300}
        value={description}
        onChange={(e) => {
          setDescription(e.target.value)
          clearFieldError('description')
        }}
        error={fieldErrors.description}
        hint={`${description.length}/300`}
      />

      <TextField
        label="Preço mensal"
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
      {locked && plan && priceCents !== plan.priceCents && (
        <p className="-mt-2 text-sm text-ink-faint">
          O novo valor vale para quem assinar depois. Quem já assina continua pagando o valor de quando assinou.
        </p>
      )}

      {locked && plan ? (
        <div className="rounded-2xl bg-card p-4 ring-1 ring-line">
          <p className="mb-2 text-sm font-medium text-ink">Serviços incluídos</p>
          <PlanItems items={plan.items} />
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-soft px-3 py-2 text-sm text-ink-muted">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
            Este plano já tem assinantes, então os serviços não mudam. Para mudar, crie um plano novo e desative este
            (quem já assina continua com ele).
          </p>
        </div>
      ) : (
        <>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-ink">Serviços incluídos</legend>
            {listed.length === 0 ? (
              <p className="rounded-xl bg-muted px-4 py-3 text-sm text-ink-soft">
                Você ainda não cadastrou serviços.{' '}
                <Link to="/painel/servicos" className="font-semibold underline">
                  Ir para Serviços
                </Link>
              </p>
            ) : (
              <ul className="divide-y divide-line-soft overflow-hidden rounded-2xl bg-card ring-1 ring-line">
                {listed.map((service) => {
                  const item = items.find((i) => i.serviceId === service.id)
                  return (
                    <li key={service.id}>
                      <CheckRow
                        checked={Boolean(item)}
                        onChange={() => toggleService(service.id)}
                        label={
                          <span>
                            {service.name} <span className="text-ink-faint">· {formatPrice(service.priceCents)}</span>
                          </span>
                        }
                      />
                      {item && <ItemOptions item={item} onChange={(changes) => updateItem(service.id, changes)} />}
                    </li>
                  )
                })}
              </ul>
            )}
            {deletedItems.length > 0 && (
              <p className="mt-1.5 text-sm text-warn">
                {deletedItems.map((i) => i.serviceName).join(', ')}{' '}
                {deletedItems.length === 1 ? 'foi excluído e sai' : 'foram excluídos e saem'} do plano ao salvar.
              </p>
            )}
            {fieldErrors.items && <p className="mt-1.5 text-sm text-danger">{fieldErrors.items}</p>}
            <p className="mt-1.5 text-sm text-ink-faint">O que o cliente não usar no mês não passa para o mês seguinte.</p>
          </fieldset>
        </>
      )}

      {plan && (
        <ActiveField
          checked={active}
          onChange={setActive}
          help="Desativado, o plano some da sua página. Quem já assina continua com ele."
        />
      )}

      <div className="pt-2">
        <Button type="submit" loading={submitting}>
          {plan ? 'Salvar alterações' : 'Criar plano'}
        </Button>
      </div>
    </form>
  )
}

function ItemOptions({ item, onChange }: { item: ItemDraft; onChange: (changes: Partial<ItemDraft>) => void }) {
  return (
    <div className="space-y-3 bg-soft px-5 pt-1 pb-4">
      <div className="flex gap-2" role="radiogroup" aria-label="Quanto o plano inclui">
        {(
          [
            ['quantity', 'Quantidade por mês'],
            ['unlimited', 'Ilimitado'],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={item.mode === mode}
            onClick={() => onChange({ mode })}
            className={`h-10 flex-1 rounded-xl text-sm font-semibold ${
              item.mode === mode ? 'bg-accent text-on-accent' : 'border border-line-strong bg-card text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {item.mode === 'quantity' ? (
        <SelectField
          label="Quantas vezes por mês"
          value={item.quantityPerMonth}
          onChange={(e) => onChange({ quantityPerMonth: Number(e.target.value) })}
        >
          {QUANTITIES.map((n) => (
            <option key={n} value={n}>
              {n} por mês
            </option>
          ))}
        </SelectField>
      ) : (
        <SelectField
          label="Limite por semana (opcional)"
          value={item.maxPerWeek ?? ''}
          onChange={(e) => onChange({ maxPerWeek: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">Sem limite</option>
          {WEEK_LIMITS.map((n) => (
            <option key={n} value={n}>
              Até {n} por semana
            </option>
          ))}
        </SelectField>
      )}
    </div>
  )
}

const SITUATION: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: 'Em dia', className: 'bg-ok-soft text-ok' },
  CANCELING: { label: 'Cancelado', className: 'bg-warn-soft text-warn' },
  PAST_DUE: { label: 'Pagamento pendente', className: 'bg-danger-soft text-danger' },
  CANCELED: { label: 'Cancelado', className: 'bg-muted text-ink-muted' },
}

/** "04/01" */
function formatShortDay(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(new Date(iso))
}

function situationOf(s: Subscriber) {
  return SITUATION[s.status === 'ACTIVE' && s.cancelAtPeriodEnd ? 'CANCELING' : s.status]
}

/** Who subscribes this plan, with their situation. */
function Subscribers({ planId, planPriceCents }: { planId: string; planPriceCents: number }) {
  const { data, isPending, error, refetch } = usePlanSubscribers(planId)

  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold text-ink">Assinantes</h2>
      {isPending ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorBlock error={error} onRetry={refetch} />
      ) : data.subscribers.length === 0 ? (
        <p className="rounded-2xl bg-card px-5 py-4 text-sm text-ink-faint ring-1 ring-line">
          Ninguém assina este plano ainda.
        </p>
      ) : (
        <ul className="divide-y divide-line-soft rounded-2xl bg-card ring-1 ring-line">
          {data.subscribers.map((s) => {
            const situation = situationOf(s)
            return (
              <li key={s.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar name={s.client.name} url={s.client.avatarUrl} size="size-10" textSize="text-base" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink">{s.client.name}</p>
                  {s.client.phone && <p className="truncate text-sm text-ink-faint">{formatPhone(s.client.phone)}</p>}
                  {s.priceCents !== planPriceCents && (
                    <p className="text-xs text-ink-faint">Paga {formatPrice(s.priceCents)}/mês (valor de quando assinou)</p>
                  )}
                  {s.status === 'ACTIVE' && s.cancelAtPeriodEnd && (
                    <p className="text-xs text-warn">Vale até {formatShortDay(s.currentPeriodEnd)}</p>
                  )}
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${situation.className}`}>
                  {situation.label}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
