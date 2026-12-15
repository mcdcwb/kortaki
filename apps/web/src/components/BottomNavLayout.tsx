import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router'

export type NavTab = { to: string; label: string; icon: LucideIcon }

/** Page content + fixed menu at the bottom (owner dashboard and client area). */
export function BottomNavLayout({ tabs, label }: { tabs: NavTab[]; label: string }) {
  return (
    <div className="min-h-dvh bg-page">
      {/* Bottom padding so the content doesn't hide behind the menu */}
      <div className="mx-auto w-full max-w-lg px-5 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))]">
        <Outlet />
      </div>
      <BottomNav tabs={tabs} label={label} />
    </div>
  )
}

/**
 * Any page + the fixed menu at the bottom, with room below the content so
 * nothing hides behind the menu.
 */
export function WithBottomNav({
  tabs,
  label,
  activeTab,
  children,
}: {
  tabs: NavTab[]
  label: string
  activeTab?: string
  children: ReactNode
}) {
  return (
    <>
      {children}
      <div className="h-[calc(4rem+env(safe-area-inset-bottom))] bg-page" aria-hidden />
      <BottomNav tabs={tabs} label={label} activeTab={activeTab} />
    </>
  )
}

type BottomNavProps = {
  tabs: NavTab[]
  label: string
  /** Tab shown as active on pages outside the tabs (e.g. "/inicio" on a business's page) */
  activeTab?: string
}

export function BottomNav({ tabs, label, activeTab }: BottomNavProps) {
  return (
    <nav
      aria-label={label}
      data-bottom-nav
      className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              className={({ isActive }) =>
                `flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition ${
                  isActive || activeTab === to ? 'text-ink' : 'text-ink-subtle hover:text-ink-muted'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className="size-6" strokeWidth={isActive || activeTab === to ? 2.25 : 1.75} aria-hidden />
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
