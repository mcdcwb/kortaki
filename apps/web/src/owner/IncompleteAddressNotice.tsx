import { MapPin } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * "Complete o endereço do seu estabelecimento": old addresses (from before the
 * separate fields) may lack the number or the neighborhood. Shown in Ajustes.
 */
export function IncompleteAddressNotice({ children }: { children?: ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-200"
    >
      <MapPin className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium">Complete o endereço do seu estabelecimento</p>
        <p className="mt-0.5 text-sm">
          CEP, rua, número, bairro, cidade e estado. Eles aparecem na sua página e no mapa.
        </p>
        {children}
      </div>
    </div>
  )
}
