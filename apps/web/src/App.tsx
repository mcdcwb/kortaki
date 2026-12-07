import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { GuestOnly, HomeRedirect, RequireRole } from './auth/guards'
import { queryClient } from './lib/query-client'
import { OwnerLayout } from './owner/OwnerLayout'
import { AgendaPage } from './owner/pages/AgendaPage'
import { BusinessHoursPage } from './owner/pages/BusinessHoursPage'
import { BusinessSettingsPage } from './owner/pages/BusinessSettingsPage'
import { ProfessionalFormPage } from './owner/pages/ProfessionalFormPage'
import { ProfessionalsPage } from './owner/pages/ProfessionalsPage'
import { ServiceFormPage } from './owner/pages/ServiceFormPage'
import { ServicesPage } from './owner/pages/ServicesPage'
import { SettingsPage } from './owner/pages/SettingsPage'
import { ClientHomePage } from './pages/ClientHomePage'
import { LoginPage } from './pages/LoginPage'
import { RegisterBusinessPage, RegisterClientPage } from './pages/RegisterPages'
import { BookingPage } from './public/BookingPage'
import { EstablishmentPage } from './public/EstablishmentPage'

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<HomeRedirect />} />

            <Route path="/entrar" element={<GuestOnly><LoginPage /></GuestOnly>} />
            <Route path="/cadastro" element={<GuestOnly><RegisterClientPage /></GuestOnly>} />
            <Route
              path="/cadastre-seu-negocio"
              element={<GuestOnly><RegisterBusinessPage /></GuestOnly>}
            />

            <Route
              path="/agendamentos"
              element={<RequireRole role="CLIENT"><ClientHomePage /></RequireRole>}
            />

            {/* Owner dashboard, with the bottom menu */}
            <Route
              path="/painel"
              element={<RequireRole role="OWNER"><OwnerLayout /></RequireRole>}
            >
              <Route index element={<Navigate to="agenda" replace />} />
              <Route path="agenda" element={<AgendaPage />} />
              <Route path="servicos" element={<ServicesPage />} />
              <Route path="servicos/novo" element={<ServiceFormPage />} />
              <Route path="servicos/:id" element={<ServiceFormPage />} />
              <Route path="equipe" element={<ProfessionalsPage />} />
              <Route path="equipe/novo" element={<ProfessionalFormPage />} />
              <Route path="equipe/:id" element={<ProfessionalFormPage />} />
              <Route path="ajustes" element={<SettingsPage />} />
              <Route path="ajustes/negocio" element={<BusinessSettingsPage />} />
              <Route path="ajustes/horarios" element={<BusinessHoursPage />} />
            </Route>

            {/* Establishment's public page and booking (the app's own pages above win over a slug) */}
            <Route path="/:slug" element={<EstablishmentPage />} />
            <Route path="/:slug/agendar" element={<BookingPage />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
