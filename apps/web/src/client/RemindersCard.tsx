import { useQuery } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FormAlert } from '../components/FormAlert'
import { Switch } from '../components/Switch'
import { ApiError, apiRequest } from '../lib/api'
import { currentSubscription, getPushState, subscribeToPush, type PushState } from '../lib/push'
import { useAuthedRequest } from '../lib/use-authed-request'

type AuthedRequest = ReturnType<typeof useAuthedRequest>

function usePushPublicKey() {
  return useQuery({
    queryKey: ['push', 'public-key'],
    queryFn: () => apiRequest<{ publicKey: string | null }>('/push/public-key'),
    staleTime: Infinity,
  })
}

/** Tells the API this device receives the logged-in client's reminders. */
function saveDevice(request: AuthedRequest, subscription: PushSubscription) {
  return request('/push/subscription', { method: 'PUT', body: subscription.toJSON() })
}

/**
 * When leaving the account ("Sair"): this device stops receiving the
 * reminders. Doesn't block the logout if something fails.
 */
export async function turnOffRemindersOnThisDevice(request: AuthedRequest) {
  try {
    const subscription = await currentSubscription()
    if (!subscription) return
    await Promise.race([
      request('/push/subscription', { method: 'DELETE', body: { endpoint: subscription.endpoint } }),
      new Promise((resolve) => setTimeout(resolve, 3000)), // slow server: don't hold the user
    ]).catch(() => {})
    await subscription.unsubscribe()
  } catch {
    // Nothing to do: the logout goes on
  }
}

/** "Lembretes de agendamento" switch, on the Profile screen. */
export function RemindersCard() {
  const request = useAuthedRequest()
  const { data: keyData } = usePushPublicKey()
  const [state, setState] = useState<PushState | 'loading'>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getPushState().then(async (found) => {
      if (!active) return
      setState(found)
      // Already on: make sure the API links this device to the account logged in now
      if (found === 'on') {
        const subscription = await currentSubscription()
        if (subscription) saveDevice(request, subscription).catch(() => {})
      }
    })
    return () => {
      active = false
    }
  }, [request])

  const serverReady = Boolean(keyData?.publicKey)

  async function turnOn() {
    if (!keyData?.publicKey) return
    // Ask for permission right away: the iPhone only shows the question right after a tap
    const subscription = await subscribeToPush(keyData.publicKey)
    if (!subscription) {
      setState(Notification.permission === 'denied' ? 'denied' : 'off')
      return
    }
    await saveDevice(request, subscription)
    setState('on')
  }

  async function turnOff() {
    const subscription = await currentSubscription()
    if (subscription) {
      await request('/push/subscription', { method: 'DELETE', body: { endpoint: subscription.endpoint } })
      await subscription.unsubscribe()
    }
    setState('off')
  }

  async function handleChange(on: boolean) {
    setError(null)
    setBusy(true)
    try {
      await (on ? turnOn() : turnOff())
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Não foi possível mudar os lembretes.')
    } finally {
      setBusy(false)
    }
  }

  const canToggle = (state === 'on' || state === 'off') && serverReady

  return (
    <section className="mt-8 rounded-2xl bg-white px-5 py-4 ring-1 ring-zinc-200">
      <div className="flex items-center gap-4">
        <Bell className="size-6 shrink-0 text-zinc-500" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-zinc-900">Lembretes de agendamento</p>
          <p className="text-sm text-zinc-500">Avisamos 1 dia antes e 2 horas antes do horário.</p>
        </div>
        {canToggle && (
          <Switch
            checked={state === 'on'}
            onChange={handleChange}
            disabled={busy}
            label="Lembretes de agendamento"
          />
        )}
      </div>

      {state !== 'loading' && <StateHint state={state} serverReady={serverReady} />}

      {error && (
        <div className="mt-3">
          <FormAlert message={error} />
        </div>
      )}
    </section>
  )
}

function StateHint({ state, serverReady }: { state: PushState; serverReady: boolean }) {
  const box = (text: string) => <p className="mt-3 rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-600">{text}</p>

  switch (state) {
    case 'needs-install':
      return box(
        'No iPhone, os lembretes só funcionam com o app na tela inicial: toque em Compartilhar e depois em "Adicionar à Tela de Início". Depois, abra o Kortakí pelo ícone e ative aqui.',
      )
    case 'denied':
      return box(
        'As notificações estão bloqueadas para o Kortakí. Para ativar, libere as notificações nas configurações do celular (ou do navegador) e volte aqui.',
      )
    case 'unsupported':
      return box('Este navegador não recebe notificações. No Android, use o Chrome; no iPhone, instale o app na tela inicial.')
    default:
      return serverReady ? null : box('Os lembretes estão indisponíveis no momento.')
  }
}
