import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, Navigate, NavLink, Outlet } from 'react-router'
import { api, getToken } from '../api/client.ts'
import type { Tenant } from '../api/types.ts'
import { NAV } from '../logic.ts'
import { type Current, isPlatformAdmin, TENANT_KEY, useLogout, useMe } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Button, ErrorText, LangSwitch } from '../ui.tsx'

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

export default function Layout() {
  const me = useMe()
  const { t } = useT()
  const logout = useLogout()
  const tenantsQ = useQuery({ queryKey: ['tenants'], queryFn: api.tenants, enabled: me.data?.user.role === 'platform_admin' })
  const [picked, setPicked] = useState(() => localStorage.getItem(TENANT_KEY) ?? '')
  if (!getToken()) return <Navigate to="/login" replace />
  if (me.isPending) return <p className="p-8 text-muted">{t.common.loading}</p>
  if (me.isError) return <div className="p-8"><ErrorText error={me.error} /></div>

  const { user, tenant } = me.data
  const admin = isPlatformAdmin(user.role)
  const tenants = tenantsQ.data ?? []
  // A tenant user is always scoped to its own tenant; only the platform admin switches.
  const ctx: Current = admin
    ? { me: me.data, tenantId: picked, tenantName: tenants.find((x) => x.id === picked)?.name ?? '', tenant: tenants.find((x) => x.id === picked) ?? null }
    : { me: me.data, tenantId: user.tenantId ?? '', tenantName: tenant?.name ?? '', tenant }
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
            Marketing
          </Link>
          <div className="ml-auto flex flex-wrap items-center gap-3 text-sm">
            {admin ? <TenantSwitcher tenants={tenants} value={picked} onChange={pick} /> : <span className="text-muted">{tenant?.name}</span>}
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
            {NAV.filter((n) => n.roles.includes(user.role)).map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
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
        <Outlet context={ctx} />
      </main>
    </div>
  )
}
