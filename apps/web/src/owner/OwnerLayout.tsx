import { BarChart3, CalendarDays, Scissors, Settings, Users } from 'lucide-react'
import { BottomNavLayout, type NavTab } from '../components/BottomNavLayout'

const tabs: NavTab[] = [
  { to: '/painel/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/painel/servicos', label: 'Serviços', icon: Scissors },
  { to: '/painel/equipe', label: 'Equipe', icon: Users },
  { to: '/painel/resumo', label: 'Resumo', icon: BarChart3 },
  { to: '/painel/ajustes', label: 'Ajustes', icon: Settings },
]

/** Owner dashboard frame, with the bottom menu. */
export function OwnerLayout() {
  return <BottomNavLayout tabs={tabs} label="Menu do painel" />
}
