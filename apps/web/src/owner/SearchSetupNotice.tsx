import { Search } from 'lucide-react'
import { Link } from 'react-router'
import type { Establishment } from './queries'

/**
 * What the business still needs to show up well in the client's search (Ajustes):
 * the type (old businesses) and the position on the map.
 */
export function SearchSetupNotice({ establishment }: { establishment: Establishment }) {
  const missingType = !establishment.type
  const missingMap = establishment.latitude === null
  if (!missingType && !missingMap) return null

  const link = 'mt-2 mr-4 inline-flex items-center gap-1 text-sm font-semibold text-warn underline'

  return (
    <div role="status" className="mb-4 flex items-start gap-3 rounded-2xl bg-warn-soft p-4 text-warn ring-1 ring-warn-line">
      <Search className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium">Apareça na busca dos clientes</p>
        <p className="mt-0.5 text-sm">
          {missingType && missingMap
            ? 'Escolha o tipo do seu negócio e marque o local no mapa.'
            : missingType
              ? 'Escolha o tipo do seu negócio, para aparecer no filtro certo.'
              : 'Marque o local no mapa, para aparecer no mapa e na busca por distância.'}
        </p>
        {missingType && (
          <Link to="/painel/ajustes/negocio#tipo" className={link}>
            Escolher tipo
          </Link>
        )}
        {missingMap && (
          <Link to="/painel/ajustes/negocio#mapa" className={link}>
            Marcar no mapa
          </Link>
        )}
      </div>
    </div>
  )
}
