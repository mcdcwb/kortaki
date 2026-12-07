import { CalendarDays, Scissors, Settings, Users, type LucideIcon } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'

const tabs: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/painel/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/painel/servicos', label: 'Serviços', icon: Scissors },
  { to: '/painel/equipe', label: 'Equipe', icon: Users },
  { to: '/painel/ajustes', label: 'Ajustes', icon: Settings },
]

/** Owner dashboard frame: page content + fixed menu at the bottom. */
export function OwnerLayout() {
  return (
    <div className="min-h-dvh bg-zinc-50">
      {/* Bottom padding so the content doesn't hide behind the menu */}
      <div className="mx-auto w-full max-w-lg px-5 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))]">
        <Outlet />
      </div>

      <nav
        aria-label="Menu do painel"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-4">
          {tabs.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                className={({ isActive }) =>
                  `flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition ${
                    isActive ? 'text-zinc-900' : 'text-zinc-400 hover:text-zinc-600'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className="size-6" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden />
                    {label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
