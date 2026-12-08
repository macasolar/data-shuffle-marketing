import { Route, Routes } from 'react-router'
import { LangProvider } from './ui.tsx'
import { Clients, Connections, Live } from './pages/Admin.tsx'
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

// The backend enforces roles; Layout only decides what each role sees in the menu.
export default function App() {
  return (
    <LangProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="nuevo" element={<NewJob />} />
          <Route path="trabajos" element={<Jobs />} />
          <Route path="trabajos/:id" element={<JobDetail />} />
          <Route path="en-vivo" element={<Live />} />
          <Route path="contactos" element={<Leads />} />
          <Route path="resultados" element={<Results />} />
          <Route path="costos" element={<Costs />} />
          <Route path="flujos" element={<Workflows />} />
          <Route path="flujos/:id/v/:v" element={<WorkflowVersion />} />
          <Route path="conocimiento" element={<Knowledge />} />
          <Route path="conexiones" element={<Connections />} />
          <Route path="clientes" element={<Clients />} />
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
    </LangProvider>
  )
}
