import { lazy, Suspense } from 'react'
import { Route, Routes, useLocation } from 'react-router'
import { getToken } from './api/client.ts'
import Landing from './landing/Landing.tsx'
import Legal from './pages/Legal.tsx'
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

// "/" is the public landing for visitors without a token; with a token it is the app as before.
function Root() {
  const { pathname } = useLocation()
  return !getToken() && pathname === '/' ? <Landing /> : <Layout />
}

// The backend enforces roles; Layout only decides what each role sees in the menu.
export default function App() {
  return (
    <LangProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/registro" element={<Signup />} />
        <Route path="/inicio" element={<Landing />} />
        <Route path="/terminos" element={<Legal kind="terms" />} />
        <Route path="/privacidad" element={<Legal kind="privacy" />} />
        <Route path="/invitacion/:token" element={<Suspense><Invite /></Suspense>} />
        <Route path="/conectar" element={<Suspense><OAuthConsent /></Suspense>} />
        <Route path="/" element={<Root />}>
          <Route index element={<Home />} />
          <Route path="nuevo" element={<NewJob />} />
          <Route path="trabajos" element={<Jobs />} />
          <Route path="trabajos/:id" element={<JobDetail />} />
          <Route path="en-vivo" element={<Live />} />
          <Route path="contactos" element={<Leads />} />
          <Route path="presencia" element={<Suspense><Dashboard /></Suspense>} />
          <Route path="presencia/plan" element={<Suspense><Presence /></Suspense>} />
          <Route path="presencia/empresa" element={<Suspense><CompanySettings /></Suspense>} />
          <Route path="presencia/historial" element={<Suspense><History /></Suspense>} />
          <Route path="presencia/kit" element={<Suspense><MediaKit /></Suspense>} />
          <Route path="presencia/api" element={<Suspense><ApiPage /></Suspense>} />
          <Route path="presencia/cuenta" element={<Suspense><Account /></Suspense>} />
          <Route path="presencia/perfil" element={<Suspense><PresenceProfile /></Suspense>} />
          <Route path="presencia/:group" element={<Suspense><Presence /></Suspense>} />
          <Route path="resultados" element={<Results />} />
          <Route path="costos" element={<Costs />} />
          <Route path="flujos" element={<Workflows />} />
          <Route path="flujos/:id/v/:v" element={<WorkflowVersion />} />
          <Route path="conocimiento" element={<Knowledge />} />
          <Route path="conexiones" element={<Connections />} />
          <Route path="clientes" element={<Clients />} />
          <Route path="admin" element={<Members />} />
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
    </LangProvider>
  )
}
