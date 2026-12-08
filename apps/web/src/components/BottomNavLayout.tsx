import type { LucideIcon } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'

export type NavTab = { to: string; label: string; icon: LucideIcon }

/** Page content + fixed menu at the bottom (owner dashboard and client area). */
export function BottomNavLayout({ tabs, label }: { tabs: NavTab[]; label: string }) {
  return (
    <div className="min-h-dvh bg-zinc-50">
      {/* Bottom padding so the content doesn't hide behind the menu */}
      <div className="mx-auto w-full max-w-lg px-5 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))]">
        <Outlet />
      </div>

      <nav
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-10 border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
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
