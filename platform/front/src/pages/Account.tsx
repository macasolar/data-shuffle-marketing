// "Mi cuenta": the personal page. Company management lives in Mi panel and Empresa y equipo.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import { useCurrent, useLogout } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { PlanCard } from './AccountPlan.tsx'
import { formValues } from '../format.ts'
import { Button, Card, ErrorText, Field, LangSwitch, Loading, Page } from '../ui.tsx'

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
      <PasswordCard hasPassword={me.hasPassword !== false} />
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">{t.account.companies}</h2>
      <ErrorText error={q.error} />
      {q.isPending ? (
        <Loading />
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {(q.data ?? []).map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <Link to="/presence" className="min-w-0 flex-1 truncate hover:underline">{c.name}</Link>
              {c.role && <span className="rounded-full bg-accent/15 px-2.5 py-1 text-xs text-accent">{c.role === 'owner' ? t.dashboard.owner : t.dashboard.editor}</span>}
            </li>
          ))}
        </ul>
      )}
    </Page>
  )
}

/** Set a password (an account made with Google or Microsoft has none) or change it. */
function PasswordCard({ hasPassword }: { hasPassword: boolean }) {
  const { t } = useT()
  const qc = useQueryClient()
  const m = useMutation({ mutationFn: (v: Record<string, string>) => api.setPassword({ ...(v.current && { current: v.current }), password: v.password! }), onSuccess: () => qc.invalidateQueries({ queryKey: ['me'] }) })
  return (
    <Card className="mb-6">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted">{t.account.password}</h2>
      {!hasPassword && <p className="mb-3 text-sm text-muted">{t.account.passwordNone}</p>}
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget
          m.mutate(formValues(form), { onSuccess: () => form.reset() })
        }}
      >
        {hasPassword && <Field label={t.account.passwordCurrent} name="current" type="password" required autoComplete="current-password" />}
        <Field label={t.account.passwordNew} name="password" type="password" required minLength={10} autoComplete="new-password" />
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" variant="secondary" disabled={m.isPending}>{t.account.passwordSet}</Button>
          {m.isSuccess && <span className="text-sm text-emerald-300">{t.account.passwordSaved}</span>}
        </div>
        <ErrorText error={m.error} />
      </form>
    </Card>
  )
}
