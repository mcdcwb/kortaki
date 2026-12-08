import { CalendarDays, House, UserRound } from 'lucide-react'
import { BottomNavLayout, type NavTab } from '../components/BottomNavLayout'

const tabs: NavTab[] = [
  { to: '/inicio', label: 'Início', icon: House },
  { to: '/agendamentos', label: 'Agendamentos', icon: CalendarDays },
  { to: '/perfil', label: 'Perfil', icon: UserRound },
]

/** Client area frame, with the bottom menu. */
export function ClientLayout() {
  return <BottomNavLayout tabs={tabs} label="Menu" />
}
