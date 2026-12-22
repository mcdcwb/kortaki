import { Home, LocateFixed, Search } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { BottomSheet, SheetButton } from '../components/BottomSheet'
import { FormAlert } from '../components/FormAlert'
import { getDevicePosition, type DevicePositionError } from './search-store'
import type { LocationChoice } from './search'

type LocationSheetProps = {
  open: boolean
  onClose: () => void
  current: LocationChoice
  /** The logged-in client has an address in the Profile */
  profileAddress: string | null
  onChoose: (location: LocationChoice) => void
}

const DEVICE_ERROR: Record<DevicePositionError, string> = {
  denied: 'O app não tem permissão para usar a localização do dispositivo. Digite seu bairro ou CEP abaixo.',
  unavailable: 'Não foi possível descobrir sua localização agora. Digite seu bairro ou CEP abaixo.',
}

/** Where to measure distances from: the phone, a typed neighborhood/CEP or the Profile address. */
export function LocationSheet({ open, onClose, current, profileAddress, onChoose }: LocationSheetProps) {
  const [place, setPlace] = useState(current.kind === 'place' ? current.text : '')
  const [locating, setLocating] = useState(false)
  const [deviceError, setDeviceError] = useState<DevicePositionError | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setDeviceError(null)
      setPlace(current.kind === 'place' ? current.text : '')
    }
  }, [open, current])

  async function useDevice() {
    setLocating(true)
    setDeviceError(null)
    try {
      onChoose({ kind: 'device', coordinates: await getDevicePosition() })
    } catch (error) {
      setDeviceError(error as DevicePositionError)
      inputRef.current?.focus()
    } finally {
      setLocating(false)
    }
  }

  function submitPlace(e: FormEvent) {
    e.preventDefault()
    const text = place.trim().replace(/\s+/g, ' ')
    if (text.length >= 2) onChoose({ kind: 'place', text })
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Onde você quer buscar?" subtitle="Usamos só para mostrar a distância">
      <SheetButton
        icon={<LocateFixed className="size-5 text-ink" aria-hidden />}
        label={locating ? 'Descobrindo sua localização...' : 'Usar a localização do dispositivo'}
        onClick={() => !locating && useDevice()}
      />
      {deviceError && (
        <div className="mt-2">
          <FormAlert message={DEVICE_ERROR[deviceError]} />
        </div>
      )}

      {profileAddress && (
        <SheetButton
          icon={<Home className="size-5 text-ink" aria-hidden />}
          label={`Usar meu endereço (${profileAddress})`}
          onClick={() => onChoose({ kind: 'profile' })}
        />
      )}

      <form onSubmit={submitPlace} className="mt-3 border-t border-line-soft pt-4">
        <label htmlFor="search-place" className="mb-1.5 block text-sm font-medium text-ink">
          Bairro ou CEP
        </label>
        <div className="flex gap-2">
          <input
            ref={inputRef}
            id="search-place"
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            placeholder="Ex.: Batel, Curitiba ou 80420-000"
            maxLength={100}
            enterKeyHint="search"
            autoComplete="off"
            className="h-12 min-w-0 flex-1 rounded-xl border border-line-strong bg-card px-4 text-base text-ink outline-none transition placeholder:text-ink-subtle focus:border-accent focus:ring-2 focus:ring-line"
          />
          <button
            type="submit"
            disabled={place.trim().length < 2}
            aria-label="Buscar neste local"
            className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent text-on-accent transition hover:bg-accent-hover disabled:opacity-50"
          >
            <Search className="size-5" aria-hidden />
          </button>
        </div>
      </form>

      {current.kind !== 'none' && (
        <button
          type="button"
          onClick={() => onChoose({ kind: 'none' })}
          className="mt-4 w-full rounded-xl py-2.5 text-sm font-medium text-ink-muted hover:bg-soft"
        >
          Buscar sem localização
        </button>
      )}
    </BottomSheet>
  )
}
