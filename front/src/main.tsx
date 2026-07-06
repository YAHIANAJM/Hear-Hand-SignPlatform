import { StrictMode } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import LoginPage    from './pages/LoginPage.tsx'
import RegisterPage from './pages/RegisterPage.tsx'
import DashboardLayout from './pages/dashboard/DashboardLayout.tsx'
import AnalyticsPage   from './pages/dashboard/AnalyticsPage.tsx'
import ComingSoon      from './pages/dashboard/ComingSoon.tsx'
import { AuthProvider, useAuth } from './AuthContext.tsx'

function ProtectedApp() {
  const { user } = useAuth()
  return user ? <App /> : <Navigate to="/login" replace />
}

function ProtectedAdminRoute({ children }: { children: ReactNode }) {
  const { user, token } = useAuth()
  if (!token) return <Navigate to="/login" replace />
  if (!user) return null
  if (user.role !== 'super_admin') return <Navigate to="/" replace />
  return <>{children}</>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login"    element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/Dashboard" element={<ProtectedAdminRoute><DashboardLayout /></ProtectedAdminRoute>}>
            <Route index element={<Navigate to="analytics" replace />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="data-feed/images" element={<ComingSoon title="Hand Sign Images" />} />
            <Route path="data-feed/words" element={<ComingSoon title="Suggested Words" />} />
          </Route>
          <Route path="/*" element={<ProtectedApp />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
)
