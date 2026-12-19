import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from 'sonner'
import { isConfigured } from './lib/supabase.js'
import { LangProvider, useI18n } from './lib/i18n.jsx'
import { AuthProvider, isProfileComplete, useAuth } from './lib/auth.jsx'
import { LookupsProvider } from './lib/lookups.jsx'
import { ROLE_HOME } from './lib/constants.js'
import { AppShell, PublicLayout } from './components/layout.jsx'
import { PageLoader } from './components/ui.jsx'

import Landing from './pages/Landing.jsx'
import Login from './pages/Login.jsx'
import Register from './pages/Register.jsx'
import CompleteProfile from './pages/CompleteProfile.jsx'
import SetupRequired from './pages/SetupRequired.jsx'
import MyComplaints from './pages/MyComplaints.jsx'
import NewComplaint from './pages/NewComplaint.jsx'
import ComplaintDetail from './pages/ComplaintDetail.jsx'
import Queue from './pages/Queue.jsx'
import Inbox from './pages/Inbox.jsx'
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'))
import Notifications from './pages/Notifications.jsx'
import Profile from './pages/Profile.jsx'
import AdminUsers from './pages/AdminUsers.jsx'
import AdminSettings from './pages/AdminSettings.jsx'
import NotFound from './pages/NotFound.jsx'

/** Requires a session, an active and complete profile, and (optionally) one of the given roles */
function RequireAuth({ roles, children }) {
  const { user, profile, role, loading } = useAuth()
  const location = useLocation()
  if (loading) return <PageLoader />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!profile) return <PageLoader />
  if (!profile.is_active) return <Navigate to="/login?disabled=1" replace />
  if (!isProfileComplete(profile) && location.pathname !== '/complete-profile') return <Navigate to="/complete-profile" replace />
  if (roles && !roles.includes(role)) return <Navigate to={ROLE_HOME[role] || '/'} replace />
  return children
}

/** Send signed-in users from /login to their home */
function GuestOnly({ children }) {
  const { user, profile, role, loading } = useAuth()
  if (loading) return <PageLoader />
  if (user && profile) return <Navigate to={isProfileComplete(profile) ? ROLE_HOME[role] || '/' : '/complete-profile'} replace />
  return children
}

function Shell() {
  const { dir } = useI18n()
  return (
    <>
      <Toaster position={dir === 'rtl' ? 'top-left' : 'top-right'} richColors closeButton dir={dir}
        toastOptions={{ style: { fontFamily: 'inherit' } }} />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Landing />} />
          <Route path="login" element={<GuestOnly><Login /></GuestOnly>} />
          <Route path="register" element={<GuestOnly><Register /></GuestOnly>} />
          <Route path="complete-profile" element={<RequireAuth><CompleteProfile /></RequireAuth>} />
        </Route>

        <Route element={<RequireAuth><AppShell /></RequireAuth>}>
          <Route path="my" element={<RequireAuth roles={['beneficiary']}><MyComplaints /></RequireAuth>} />
          <Route path="my/new" element={<RequireAuth roles={['beneficiary']}><NewComplaint /></RequireAuth>} />
          <Route path="complaints/:id" element={<ComplaintDetail />} />
          <Route path="queue" element={<RequireAuth roles={['supervisor', 'researcher', 'committee', 'admin']}><Queue /></RequireAuth>} />
          <Route path="inbox" element={<RequireAuth roles={['provider', 'department']}><Inbox /></RequireAuth>} />
          <Route path="dashboard" element={<RequireAuth roles={['supervisor', 'committee', 'admin']}><Suspense fallback={<PageLoader />}><Dashboard /></Suspense></RequireAuth>} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="profile" element={<Profile />} />
          <Route path="admin/users" element={<RequireAuth roles={['admin']}><AdminUsers /></RequireAuth>} />
          <Route path="admin/settings" element={<RequireAuth roles={['admin']}><AdminSettings /></RequireAuth>} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  )
}

export default function App() {
  if (!isConfigured) {
    return (
      <LangProvider>
        <SetupRequired />
      </LangProvider>
    )
  }
  return (
    <LangProvider>
      <BrowserRouter>
        <AuthProvider>
          <LookupsProvider>
            <Shell />
          </LookupsProvider>
        </AuthProvider>
      </BrowserRouter>
    </LangProvider>
  )
}
