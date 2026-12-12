// "Mi cuenta": the personal page. Company management lives in Mi panel and Empresa y equipo.
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import { useCurrent, useLogout } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { ApiAccess, PlanCard } from './AccountPlan.tsx'
import { Button, Card, ErrorText, LangSwitch, Loading, Page } from '../ui.tsx'

export default function Account() {
  const { t } = useT()
  const { me } = useCurrent()
  const logout = useLogout()
  const [planOpen, setPlanOpen] = useState(false)
  const q = useQuery({ queryKey: ['companies'], queryFn: api.companies })
  return (
    <Page title={t.nav.account}>
      <Card className="mb-6 flex flex-wrap items-center gap-4">
        <p className="min-w-0 flex-1 truncate text-sm">{me.user.email}</p>
        <LangSwitch />
        <Button variant="secondary" onClick={logout}>{t.layout.logout}</Button>
      </Card>
      <PlanCard open={planOpen} setOpen={setPlanOpen} />
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">{t.account.companies}</h2>
      <ErrorText error={q.error} />
      {q.isPending ? (
        <Loading />
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {(q.data ?? []).map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <Link to="/presencia" className="min-w-0 flex-1 truncate hover:underline">{c.name}</Link>
              {c.role && <span className="rounded-full bg-accent/15 px-2.5 py-1 text-xs text-accent">{c.role === 'owner' ? t.dashboard.owner : t.dashboard.editor}</span>}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6">
        <ApiAccess onSeePlans={() => setPlanOpen(true)} />
      </div>
    </Page>
  )
}
