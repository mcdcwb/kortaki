import { CalendarDays, House, Search, UserRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { useAuth } from '../auth/auth-context'
import { BottomNavLayout, WithBottomNav, type NavTab } from '../components/BottomNavLayout'

const tabs: NavTab[] = [
  { to: '/inicio', label: 'Início', icon: House },
  { to: '/buscar', label: 'Buscar', icon: Search },
  { to: '/agendamentos', label: 'Agendamentos', icon: CalendarDays },
  { to: '/perfil', label: 'Perfil', icon: UserRound },
]

/** Client area frame, with the bottom menu. */
export function ClientLayout() {
  return <BottomNavLayout tabs={tabs} label="Menu" />
}

/**
 * Business page, booking flow and "Buscar": a logged-in client keeps the bottom menu
 * (with `activeTab` marked, "Início" by default); visitors and owners see the page without it.
 */
export function ClientMenuIfLoggedIn({ children, activeTab = '/inicio' }: { children: ReactNode; activeTab?: string }) {
  const { user } = useAuth()
  if (user?.role !== 'CLIENT') return children

  return (
    <WithBottomNav tabs={tabs} label="Menu" activeTab={activeTab}>
      {children}
    </WithBottomNav>
  )
}
