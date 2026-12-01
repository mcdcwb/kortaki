import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { GuestOnly, HomeRedirect, RequireRole } from './auth/guards'
import { ClientHomePage } from './pages/ClientHomePage'
import { LoginPage } from './pages/LoginPage'
import { OwnerDashboardPage } from './pages/OwnerDashboardPage'
import { RegisterBusinessPage, RegisterClientPage } from './pages/RegisterPages'

export default function App() {
  return (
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
          <Route
            path="/painel"
            element={<RequireRole role="OWNER"><OwnerDashboardPage /></RequireRole>}
          />

          {/* The establishment page (/:slug) comes in a later step */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
