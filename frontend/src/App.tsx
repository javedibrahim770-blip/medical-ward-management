import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './layouts/AppLayout.tsx'
import RequireAuth from './auth/RequireAuth.tsx'
import LoginPage from './pages/LoginPage.tsx'
import DashboardPage from './pages/DashboardPage.tsx'
import PatientsPage from './pages/PatientsPage.tsx'
import PatientDetailPage from './pages/PatientDetailPage.tsx'
import StaffPage from './pages/StaffPage.tsx'
import AiAssistantPage from './pages/AiAssistantPage.tsx'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="patients" element={<PatientsPage />} />
        <Route path="patients/:id" element={<PatientDetailPage />} />
        <Route path="staff" element={<StaffPage />} />
        <Route path="ai" element={<AiAssistantPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
