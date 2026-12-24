import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { api, getToken } from '../api/client.ts'
import type { Company, Tenant } from '../api/types.ts'
import { type Area, AREA_HOME, areaOf, HIDDEN_AREAS, NAV, PRESENCE_GROUPS } from '../logic.ts'
import { type Current, isPlatformAdmin, TENANT_KEY, useCompanyToken, useLogout, useMe } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Button, Card, ErrorText, Field, LangSwitch } from '../ui.tsx'
import { siteUrl } from '../site.ts'

/** Creates a company and opens its business profile wizard. A member switches to it; the platform admin passes `select` and picks it in the tenant selector. */
export function NewCompanyForm({ onDone, select }: { onDone?: () => void; select?: (id: string) => void }) {
  const { t } = useT()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const applyToken = useCompanyToken()
  const create = useMutation({
    mutationFn: api.createCompany,
    onSuccess: async (r) => {
      if (select) {
        await qc.invalidateQueries({ queryKey: ['tenants'] })
        await qc.invalidateQueries({ queryKey: ['companies'] })
        select(r.company.id)
      } else await applyToken(r.token)
      onDone?.()
      navigate('/presencia/perfil')
    },
  })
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

const link = (isActive: boolean) =>
  `block truncate rounded-md px-3 py-1.5 text-sm ${isActive ? 'bg-accent/15 font-medium text-ink' : 'text-muted hover:bg-line hover:text-ink'}`

/** The company picker: a member's companies or, for the platform admin, every tenant; both end with "+ New company". */
function CompanyPicker({ admin, tenants, companies, value, onSelect }: { admin: boolean; tenants: Tenant[]; companies: Company[]; value: string; onSelect: (id: string) => void }) {
  const { t } = useT()
  const [adding, setAdding] = useState(false)
  const applyToken = useCompanyToken()
  const pick = useMutation({ mutationFn: api.switchCompany, onSuccess: (r) => applyToken(r.token) })
  const options = admin ? tenants : companies
  return (
    <div className="space-y-2">
      {(admin || value) && (
        <label className="block text-xs text-muted">
          {admin ? t.layout.client : t.layout.company}
          <select
            className="mt-1 w-full rounded-md border border-line bg-bg px-2 py-1.5 text-sm text-ink"
            value={value}
            disabled={pick.isPending}
            onChange={(e) => (admin ? onSelect(e.target.value) : pick.mutate(e.target.value))}
          >
            {admin && <option value="">{t.layout.allTenants}</option>}
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <ErrorText error={pick.error} />
      {adding ? (
        <NewCompanyForm onDone={() => setAdding(false)} select={admin ? onSelect : undefined} />
      ) : (
        <button type="button" className="w-full rounded-md border border-line px-2 py-1.5 text-left text-sm hover:border-accent" onClick={() => setAdding(true)}>
          + {t.layout.newCompany}
        </button>
      )}
    </div>
  )
}

function Sidebar(p: { area: Area; admin: boolean; role: Current['me']['user']['role']; email: string; tenants: Tenant[]; companies: Company[]; tenantId: string; tenantName: string; member: boolean; hasTenant: boolean; otherAreas: Area[]; onSelect: (id: string) => void; onLogout: () => void }) {
  const { t } = useT()
  const staff = !p.admin && !p.member
  const showCompany = p.area === 'presence' && (p.admin || p.hasTenant)
  return (
    <div className="flex min-h-full flex-col gap-5 p-4">
      <Link to={AREA_HOME.presence} className="flex items-center gap-2 font-display text-lg font-semibold">
        <img src="/iapuru-symbol-on-dark.svg" alt="" className="h-7 w-7" />
        <span className="font-display">iapuru</span>
        <span className="text-xs font-normal text-muted">v{import.meta.env.VITE_APP_VERSION}</span>
      </Link>
      {staff ? <span className="text-sm text-muted">{p.tenantName}</span> : (p.admin || p.hasTenant) && <CompanyPicker admin={p.admin} tenants={p.tenants} companies={p.companies} value={p.tenantId} onSelect={p.onSelect} />}
      <NavLink to="/presencia" end className={({ isActive }) => link(isActive)}>
        {t.nav.presenceDashboard}
      </NavLink>
      <nav aria-label={t.layout.navLabel} className="space-y-5">
        {showCompany && (
          <div className="space-y-1">
            <p className="truncate px-3 text-xs font-semibold uppercase tracking-wider text-muted">{p.tenantName || t.layout.allTenants}</p>
            {['/presencia/plan', '/presencia/kit', ...PRESENCE_GROUPS.map((g) => `/presencia/${g.id}`), '/presencia/empresa', '/presencia/historial'].map((to) => {
              const n = NAV.find((x) => x.to === to)!
              return (
                <NavLink key={to} to={to} className={({ isActive }) => link(isActive)}>
                  {t.nav[n.label]}
                </NavLink>
              )
            })}
          </div>
        )}
        {p.area !== 'presence' && (
          <div className="space-y-1">
            {NAV.filter((n) => n.area === p.area && n.roles.includes(p.role)).map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === AREA_HOME[n.area]} className={({ isActive }) => link(isActive)}>
                {t.nav[n.label]}
              </NavLink>
            ))}
          </div>
        )}
      </nav>
      <div className="mt-auto space-y-3">
        {p.otherAreas.length > 0 && (
          <nav aria-label={t.layout.areasLabel} className="space-y-1">
            {p.otherAreas.map((a) => (
              <Link key={a} to={AREA_HOME[a]} className={link(false)}>
                {t.nav[a]}
              </Link>
            ))}
          </nav>
        )}
        <div className="space-y-2 border-t border-line pt-3 text-sm">
          <p className="truncate text-muted" title={t.role[p.role]}>
            {p.email}
          </p>
          <NavLink to="/presencia/cuenta" className={({ isActive }) => link(isActive)}>
            {t.nav.account}
          </NavLink>
          <NavLink to="/presencia/api" className={({ isActive }) => link(isActive)}>
            {t.keys.title}
          </NavLink>
          <a href={siteUrl()} className={link(false)}>
            {t.layout.landing}
          </a>
          <div className="flex items-center gap-2">
            <LangSwitch />
            <Button variant="secondary" onClick={p.onLogout}>
              {t.layout.logout}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Pages of the person, not of a company: they open before the first company exists (an assistant can create it). */
const ACCOUNT_PAGES = ['/presencia/api', '/presencia/cuenta']

export default function Layout() {
  const me = useMe()
  const { t } = useT()
  const logout = useLogout()
  const tenantsQ = useQuery({ queryKey: ['tenants'], queryFn: api.tenants, enabled: me.data?.user.role === 'platform_admin' })
  const [picked, setPicked] = useState(() => localStorage.getItem(TENANT_KEY) ?? '')
  const [open, setOpen] = useState(false)
  const menuBtn = useRef<HTMLButtonElement>(null)
  const drawer = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const area = areaOf(pathname)
  // Escape closes the drawer and hands focus back to its button; opening moves focus into it.
  useEffect(() => {
    if (!open) return
    drawer.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      menuBtn.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  if (!getToken()) return <Navigate to="/login" replace />
  if (me.isPending) return <p className="p-8 text-muted">{t.common.loading}</p>
  if (me.isError) return <div className="p-8"><ErrorText error={me.error} /></div>

  const { user, tenant } = me.data
  const admin = isPlatformAdmin(user.role)
  const member = user.role === 'member'
  // A role sees only the areas it has menu entries in; a member, only the online presence.
  const areas = (Object.keys(AREA_HOME) as Area[]).filter((a) => NAV.some((n) => n.area === a && n.roles.includes(user.role)))
  if (!areas.includes(area)) return <Navigate to={AREA_HOME[areas[0] ?? 'presence']} replace />
  const tabs = areas.filter((a) => !HIDDEN_AREAS.includes(a))
  const tenants = tenantsQ.data ?? []
  const selectTenant = (id: string) => {
    setPicked(id)
    if (id) localStorage.setItem(TENANT_KEY, id)
    else localStorage.removeItem(TENANT_KEY)
  }
  // A tenant user is always scoped to its own tenant; only the platform admin switches.
  const ctx: Current = admin
    ? { me: me.data, tenantId: picked, tenantName: tenants.find((x) => x.id === picked)?.name ?? '', tenant: tenants.find((x) => x.id === picked) ?? null, selectTenant }
    : { me: me.data, tenantId: tenant?.id ?? '', tenantName: tenant?.name ?? '', tenant, selectTenant }

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-1 focus:text-bg">
        {t.layout.skip}
      </a>
      <div className="flex items-center gap-3 border-b border-line bg-surface px-4 py-2 md:hidden relative z-40">
        <button
          ref={menuBtn}
          type="button"
          aria-expanded={open}
          aria-controls="sidebar"
          className="rounded-md border border-line px-3 py-1.5 text-sm"
          onClick={() => setOpen((o) => !o)}
        >
          {open ? t.layout.closeMenu : t.layout.menu}
        </button>
        <span className="font-display font-semibold">iapuru</span>
      </div>
      {open && <div className="fixed inset-0 z-20 bg-black/50 md:hidden" aria-hidden onClick={() => setOpen(false)} />}
      <aside
        id="sidebar"
        ref={drawer}
        tabIndex={-1}
        aria-label={t.layout.sidebar}
        className={`fixed inset-y-0 left-0 z-30 w-64 overflow-y-auto pt-14 md:pt-0 border-r border-line bg-surface outline-none transition-transform md:translate-x-0 ${open ? '' : '-translate-x-full'}`}
        onClick={(e) => (e.target as HTMLElement).closest('a') && setOpen(false)}
      >
        <Sidebar
          area={area}
          admin={admin}
          role={user.role}
          email={user.email}
          tenants={tenants}
          companies={me.data.companies ?? []}
          tenantId={ctx.tenantId}
          tenantName={ctx.tenantName}
          member={member}
          hasTenant={!!tenant}
          otherAreas={tabs.filter((a) => a !== 'presence' && a !== area)}
          onSelect={selectTenant}
          onLogout={logout}
        />
      </aside>
      <main id="main" className="mx-auto max-w-6xl px-4 py-6 md:ml-64">
        {member && !tenant && !ACCOUNT_PAGES.includes(pathname) ? (
          <Card className="mx-auto max-w-xl space-y-3">
            <h1 className="font-display text-2xl font-semibold">{t.layout.firstCompany}</h1>
            <p className="text-sm text-muted">{t.layout.firstCompanyHelp}</p>
            <NewCompanyForm />
            <p className="text-sm"><Link to="/presencia/api" className="text-accent underline">{t.layout.firstCompanyAi}</Link></p>
          </Card>
        ) : (
          <Outlet context={ctx} />
        )}
      </main>
    </div>
  )
}
