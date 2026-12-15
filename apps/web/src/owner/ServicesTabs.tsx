import { NavLink } from 'react-router'

const tabs = [
  { to: '/painel/servicos', label: 'Serviços' },
  { to: '/painel/servicos/planos', label: 'Planos' },
]

/** "Serviços | Planos" switch at the top of the Serviços tab. */
export function ServicesTabs() {
  return (
    <nav aria-label="Serviços e planos" className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-strong/70 p-1">
      {tabs.map(({ to, label }) => (
        <NavLink
          key={to}
          to={to}
          end
          className={({ isActive }) =>
            `rounded-lg py-2 text-center text-sm font-semibold transition-colors ${
              isActive ? 'bg-card text-ink shadow-sm dark:bg-strong' : 'text-ink-muted hover:text-ink'
            }`
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  )
}
