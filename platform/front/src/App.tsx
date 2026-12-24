import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { getToken } from './api/client.ts'
import Signup from './pages/Signup.tsx'
import { LangProvider } from './ui.tsx'
import { Clients, Connections, Live, Members } from './pages/Admin.tsx'
import Home from './pages/Home.tsx'
import { Costs, Results } from './pages/Insights.tsx'
import JobDetail from './pages/JobDetail.tsx'
import Jobs from './pages/Jobs.tsx'
import Knowledge from './pages/Knowledge.tsx'
import Layout from './pages/Layout.tsx'
import Leads from './pages/Leads.tsx'
import Login from './pages/Login.tsx'
import NewJob from './pages/NewJob.tsx'
import { WorkflowVersion, Workflows } from './pages/Workflows.tsx'

// The checklist content is large; it loads only when its page opens.
const Presence = lazy(() => import('./pages/Presence.tsx'))
const MediaKit = lazy(() => import('./pages/MediaKit.tsx'))
const Invite = lazy(() => import('./pages/Invite.tsx'))
const OAuthConsent = lazy(() => import('./pages/OAuthConsent.tsx'))
const Account = lazy(() => import('./pages/Account.tsx'))
const Dashboard = lazy(() => import('./pages/Dashboard.tsx'))
const CompanySettings = lazy(() => import('./pages/CompanySettings.tsx'))
const History = lazy(() => import('./pages/History.tsx'))
const PresenceProfile = lazy(() => import('./pages/PresenceProfile.tsx'))
const ApiPage = lazy(() => import('./pages/AccountPlan.tsx'))

// "/" without a token shows the login (the homepage is its own site, iapuru.com); with a token it is the app.
function Root() {
  const { pathname } = useLocation()
  return !getToken() && pathname === '/' ? <Login /> : <Layout />
}

// Old Spanish paths still live in links (connector sign-ins in progress, the homepage, bookmarks, invites): same page, English path.
const LEGACY: [string, string][] = [
  ['/presencia/empresa', '/presence/company'], ['/presencia/historial', '/presence/history'], ['/presencia/cuenta', '/presence/account'],
  ['/presencia/perfil', '/presence/profile'], ['/presencia', '/presence'], ['/trabajos', '/jobs'], ['/nuevo', '/new'], ['/en-vivo', '/live'],
  ['/contactos', '/contacts'], ['/resultados', '/results'], ['/costos', '/costs'], ['/flujos', '/workflows'], ['/conocimiento', '/knowledge'],
  ['/conexiones', '/connections'], ['/clientes', '/clients'], ['/registro', '/signup'], ['/conectar', '/connect'], ['/invitacion', '/invite'],
]
const legacyPath = (path: string) => {
  const hit = LEGACY.find(([old]) => path === old || path.startsWith(`${old}/`))
  return hit ? hit[1] + path.slice(hit[0].length) : null
}

// The backend enforces roles; Layout only decides what each role sees in the menu.
export default function App() {
  const { pathname, search, hash } = useLocation()
  const moved = legacyPath(pathname)
  if (moved) return <Navigate to={moved + search + hash} replace />
  return (
    <LangProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/invite/:token" element={<Suspense><Invite /></Suspense>} />
        <Route path="/connect" element={<Suspense><OAuthConsent /></Suspense>} />
        <Route path="/" element={<Root />}>
          <Route index element={<Home />} />
          <Route path="new" element={<NewJob />} />
          <Route path="jobs" element={<Jobs />} />
          <Route path="jobs/:id" element={<JobDetail />} />
          <Route path="live" element={<Live />} />
          <Route path="contacts" element={<Leads />} />
          <Route path="presence" element={<Suspense><Dashboard /></Suspense>} />
          <Route path="presence/plan" element={<Suspense><Presence /></Suspense>} />
          <Route path="presence/company" element={<Suspense><CompanySettings /></Suspense>} />
          <Route path="presence/history" element={<Suspense><History /></Suspense>} />
          <Route path="presence/kit" element={<Suspense><MediaKit /></Suspense>} />
          <Route path="presence/api" element={<Suspense><ApiPage /></Suspense>} />
          <Route path="presence/account" element={<Suspense><Account /></Suspense>} />
          <Route path="presence/profile" element={<Suspense><PresenceProfile /></Suspense>} />
          <Route path="presence/:group" element={<Suspense><Presence /></Suspense>} />
          <Route path="results" element={<Results />} />
          <Route path="costs" element={<Costs />} />
          <Route path="workflows" element={<Workflows />} />
          <Route path="workflows/:id/v/:v" element={<WorkflowVersion />} />
          <Route path="knowledge" element={<Knowledge />} />
          <Route path="connections" element={<Connections />} />
          <Route path="clients" element={<Clients />} />
          <Route path="admin" element={<Members />} />
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
    </LangProvider>
  )
}
