import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { GuestOnly, HomeRedirect, RequireRole } from './auth/guards'
import { ClientLayout, ClientMenuIfLoggedIn } from './client/ClientLayout'
import { AppointmentsPage } from './client/pages/AppointmentsPage'
import { FavoritesPage } from './client/pages/FavoritesPage'
import { HomePage } from './client/pages/HomePage'
import { MyPlansPage } from './client/pages/MyPlansPage'
import { ProfilePage } from './client/pages/ProfilePage'
import { NotificationNavigation } from './components/NotificationNavigation'
import { OfflineBanner } from './components/OfflineBanner'
import { ServerWakingBanner } from './components/ServerWakingBanner'
import { SplashScreen } from './components/SplashScreen'
import { UpdateBanner } from './components/UpdateBanner'
import { queryClient } from './lib/query-client'
import { OwnerLayout } from './owner/OwnerLayout'
import { AgendaPage } from './owner/pages/AgendaPage'
import { SummaryPage } from './owner/pages/SummaryPage'
import { NewBookingPage } from './owner/pages/NewBookingPage'
import { BusinessHoursPage } from './owner/pages/BusinessHoursPage'
import { BusinessSettingsPage } from './owner/pages/BusinessSettingsPage'
import { OwnerReviewsPage } from './owner/pages/ReviewsPage'
import { PlanFormPage } from './owner/pages/PlanFormPage'
import { PlansPage } from './owner/pages/PlansPage'
import { ProfessionalFormPage } from './owner/pages/ProfessionalFormPage'
import { ProfessionalsPage } from './owner/pages/ProfessionalsPage'
import { ServiceFormPage } from './owner/pages/ServiceFormPage'
import { ServicesPage } from './owner/pages/ServicesPage'
import { SettingsPage } from './owner/pages/SettingsPage'
import { LoginPage } from './pages/LoginPage'
import { RegisterBusinessPage, RegisterClientPage } from './pages/RegisterPages'
import { BookingPage } from './public/BookingPage'
import { EstablishmentApp } from './public/EstablishmentApp'
import { EstablishmentPage } from './public/EstablishmentPage'
import { ReviewsPage } from './public/ReviewsPage'
import { SearchPage } from './search/SearchPage'

/** /painel/ajustes/planos[/novo|/:id] → /painel/servicos/planos[...] */
function OldPlansRedirect() {
  const rest = useParams()['*']
  return <Navigate to={`/painel/servicos/planos${rest ? `/${rest}` : ''}`} replace />
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <OfflineBanner />
        <ServerWakingBanner />
        <UpdateBanner />
        <SplashScreen />
        <BrowserRouter>
          <NotificationNavigation />
          <Routes>
            <Route path="/" element={<HomeRedirect />} />

            <Route path="/entrar" element={<GuestOnly><LoginPage /></GuestOnly>} />
            <Route path="/cadastro" element={<GuestOnly><RegisterClientPage /></GuestOnly>} />
            <Route
              path="/cadastre-seu-negocio"
              element={<GuestOnly><RegisterBusinessPage /></GuestOnly>}
            />

            {/* Client area, with the bottom menu */}
            <Route element={<RequireRole role="CLIENT"><ClientLayout /></RequireRole>}>
              <Route path="/inicio" element={<HomePage />} />
              <Route path="/agendamentos" element={<AppointmentsPage />} />
              <Route path="/perfil" element={<ProfilePage />} />
              <Route path="/perfil/favoritos" element={<FavoritesPage />} />
              <Route path="/perfil/planos" element={<MyPlansPage />} />
            </Route>

            {/* Owner dashboard, with the bottom menu */}
            <Route
              path="/painel"
              element={<RequireRole role="OWNER"><OwnerLayout /></RequireRole>}
            >
              {/* The owner lands on the "Resumo" */}
              <Route index element={<Navigate to="agenda" replace />} />
              <Route path="resumo" element={<SummaryPage />} />
              <Route path="agenda" element={<AgendaPage />} />
              <Route path="agenda/novo" element={<NewBookingPage />} />
              <Route path="servicos" element={<ServicesPage />} />
              <Route path="servicos/planos" element={<PlansPage />} />
              <Route path="servicos/planos/novo" element={<PlanFormPage />} />
              <Route path="servicos/planos/:id" element={<PlanFormPage />} />
              <Route path="servicos/novo" element={<ServiceFormPage />} />
              <Route path="servicos/:id" element={<ServiceFormPage />} />
              <Route path="equipe" element={<ProfessionalsPage />} />
              <Route path="equipe/novo" element={<ProfessionalFormPage />} />
              <Route path="equipe/:id" element={<ProfessionalFormPage />} />
              <Route path="ajustes" element={<SettingsPage />} />
              <Route path="ajustes/negocio" element={<BusinessSettingsPage />} />
              <Route path="ajustes/horarios" element={<BusinessHoursPage />} />
              <Route path="ajustes/avaliacoes" element={<OwnerReviewsPage />} />
              {/* Old addresses: plans used to live in Ajustes */}
              <Route path="ajustes/planos/*" element={<OldPlansRedirect />} />
            </Route>

            {/* Search: open to everyone; a logged-in client sees it with the bottom menu */}
            <Route path="/buscar" element={<ClientMenuIfLoggedIn activeTab="/buscar"><SearchPage /></ClientMenuIfLoggedIn>} />

            {/* Establishment's public page and booking (the app's own pages above win over a slug) */}
            {/* EstablishmentApp: installing the app here gives it the business's name and logo */}
            <Route path="/:slug" element={<EstablishmentApp />}>
              <Route index element={<ClientMenuIfLoggedIn><EstablishmentPage /></ClientMenuIfLoggedIn>} />
              <Route path="agendar" element={<ClientMenuIfLoggedIn><BookingPage /></ClientMenuIfLoggedIn>} />
              <Route path="avaliacoes" element={<ClientMenuIfLoggedIn><ReviewsPage /></ClientMenuIfLoggedIn>} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
