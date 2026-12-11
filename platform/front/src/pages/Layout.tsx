import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router'
import { api, getToken, setToken } from '../api/client.ts'
import type { Company, Tenant } from '../api/types.ts'
import { type Area, AREA_HOME, areaOf, NAV } from '../logic.ts'
import { type Current, isPlatformAdmin, TENANT_KEY, useLogout, useMe } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Button, Card, ErrorText, Field, LangSwitch } from '../ui.tsx'

function TenantSwitcher({ tenants, value, onChange }: { tenants: Tenant[]; value: string; onChange: (id: string) => void }) {
  const { t } = useT()
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted">{t.layout.client}</span>
      <select className="rounded-md border border-line bg-bg px-2 py-1 text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t.layout.allClients}</option>
        {tenants.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
    </label>
  )
}

/** A member's session is scoped to one company: switching or creating one swaps the token and reloads every query. */
function useCompanyToken() {
  const qc = useQueryClient()
  return async (token: string) => {
    setToken(token)
    await qc.resetQueries()
  }
}

function NewCompanyForm({ onDone }: { onDone?: () => void }) {
  const { t } = useT()
  const applyToken = useCompanyToken()
  const create = useMutation({ mutationFn: api.createCompany, onSuccess: async (r) => { await applyToken(r.token); onDone?.() } })
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        const name = new FormData(e.currentTarget).get('name')
        if (typeof name === 'string' && name.trim()) create.mutate(name.trim())
      }}
    >
      <Field label={t.layout.companyName} name="name" required minLength={2} maxLength={120} autoComplete="organization" />
      <Button type="submit" disabled={create.isPending}>
        {t.layout.create}
      </Button>
      {onDone && (
        <Button type="button" variant="secondary" onClick={onDone}>
          {t.layout.cancel}
        </Button>
      )}
      <ErrorText error={create.error} />
    </form>
  )
}

function CompanySwitcher({ companies, value }: { companies: Company[]; value: string }) {
  const { t } = useT()
  const applyToken = useCompanyToken()
  const [adding, setAdding] = useState(false)
  const pick = useMutation({ mutationFn: api.switchCompany, onSuccess: (r) => applyToken(r.token) })
  if (adding) return <NewCompanyForm onDone={() => setAdding(false)} />
  return (
    <div className="flex items-center gap-2 text-sm">
      <label className="flex items-center gap-2">
        <span className="text-muted">{t.layout.company}</span>
        <select className="rounded-md border border-line bg-bg px-2 py-1 text-sm" value={value} disabled={pick.isPending} onChange={(e) => pick.mutate(e.target.value)}>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <Button variant="secondary" onClick={() => setAdding(true)}>
        + {t.layout.newCompany}
      </Button>
      <ErrorText error={pick.error} />
    </div>
  )
}

export default function Layout() {
  const me = useMe()
  const { t } = useT()
  const logout = useLogout()
  const tenantsQ = useQuery({ queryKey: ['tenants'], queryFn: api.tenants, enabled: me.data?.user.role === 'platform_admin' })
  const [picked, setPicked] = useState(() => localStorage.getItem(TENANT_KEY) ?? '')
  const area = areaOf(useLocation().pathname)
  if (!getToken()) return <Navigate to="/login" replace />
  if (me.isPending) return <p className="p-8 text-muted">{t.common.loading}</p>
  if (me.isError) return <div className="p-8"><ErrorText error={me.error} /></div>

  const { user, tenant } = me.data
  const admin = isPlatformAdmin(user.role)
  const member = user.role === 'member'
  // A role sees only the areas it has menu entries in; a member, only the online presence.
  const areas = (Object.keys(AREA_HOME) as Area[]).filter((a) => NAV.some((n) => n.area === a && n.roles.includes(user.role)))
  if (!areas.includes(area)) return <Navigate to={AREA_HOME[areas[0] ?? 'presence']} replace />
  const tenants = tenantsQ.data ?? []
  // A tenant user is always scoped to its own tenant; only the platform admin switches.
  const ctx: Current = admin
    ? { me: me.data, tenantId: picked, tenantName: tenants.find((x) => x.id === picked)?.name ?? '', tenant: tenants.find((x) => x.id === picked) ?? null }
    : { me: me.data, tenantId: tenant?.id ?? '', tenantName: tenant?.name ?? '', tenant }
  const pick = (id: string) => {
    setPicked(id)
    if (id) localStorage.setItem(TENANT_KEY, id)
    else localStorage.removeItem(TENANT_KEY)
  }

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded focus:bg-accent focus:px-3 focus:py-1 focus:text-bg">
        {t.layout.skip}
      </a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 font-display text-lg font-semibold">
            <img src="/logo.svg" alt="" className="h-7 w-7" />
            Data-Shuffle
          </Link>
          {areas.length > 1 && (
          <nav aria-label={t.layout.areasLabel} className="flex gap-1 rounded-lg bg-bg p-1">
            {areas.map((a) => (
              <Link
                key={a}
                to={AREA_HOME[a]}
                aria-current={a === area ? 'page' : undefined}
                className={`rounded-md px-3 py-1 text-sm ${a === area ? 'bg-accent/20 font-medium text-ink' : 'text-muted hover:bg-line hover:text-ink'}`}
              >
                {t.nav[a]}
              </Link>
            ))}
          </nav>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-3 text-sm">
            {admin ? (
              <TenantSwitcher tenants={tenants} value={picked} onChange={pick} />
            ) : member ? (
              tenant && <CompanySwitcher companies={me.data.companies ?? []} value={tenant.id} />
            ) : (
              <span className="text-muted">{tenant?.name}</span>
            )}
            <span className="hidden text-muted sm:inline" title={t.role[user.role]}>
              {user.email}
            </span>
            <LangSwitch />
            <Button variant="secondary" onClick={logout}>
              {t.layout.logout}
            </Button>
          </div>
          {/* Scrolls sideways on small screens instead of wrapping into many lines. */}
          <nav aria-label={t.layout.navLabel} className="-mx-1 flex w-full gap-1 overflow-x-auto">
            {NAV.filter((n) => n.area === area && n.roles.includes(user.role)).map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === AREA_HOME[n.area]}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${isActive ? 'bg-accent/15 font-medium text-ink' : 'text-muted hover:bg-line hover:text-ink'}`
                }
              >
                {t.nav[n.label]}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-6">
        {member && !tenant ? (
          <Card className="mx-auto max-w-xl space-y-3">
            <h1 className="font-display text-2xl font-semibold">{t.layout.firstCompany}</h1>
            <p className="text-sm text-muted">{t.layout.firstCompanyHelp}</p>
            <NewCompanyForm />
          </Card>
        ) : (
          <Outlet context={ctx} />
        )}
      </main>
    </div>
  )
}
