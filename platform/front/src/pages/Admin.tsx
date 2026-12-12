import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { CreateUserBody, Tenant } from '../api/types.ts'
import { ITEMS } from '../checklist/data.ts'
import { fmtDate, fmtUsd, formValues } from '../format.ts'
import { useT } from '../i18n.tsx'
import { isPlatformAdmin, useAction, useCurrent } from '../hooks.ts'
import { Button, Card, Empty, ErrorText, Field, Loading, Page, PickTenant, Select, Stat, Status, Table } from '../ui.tsx'

// ---------- En vivo (platform admin) ----------

export function Live() {
  const { t } = useT()
  const q = useQuery({ queryKey: ['live'], queryFn: api.live, refetchInterval: 5_000 })
  const pause = useAction(api.pause)
  const d = q.data
  return (
    <Page
      title={t.nav.live}
      actions={
        d && (
          <Button variant={d.paused ? 'primary' : 'danger'} disabled={pause.isPending} onClick={() => pause.mutate({ paused: !d.paused })}>
            {d.paused ? t.live.resume : t.live.pause}
          </Button>
        )
      }
    >
      <p className="mb-4 text-sm text-muted" aria-live="polite">
        {t.live.refresh}{d?.paused && t.live.paused}
      </p>
      <ErrorText error={q.error ?? pause.error} />
      {q.isPending ? (
        <Loading />
      ) : (
        d && (
          <div className="space-y-6">
            <section aria-labelledby="h-queues">
              <h2 id="h-queues" className="mb-2 font-semibold">{t.live.queues}</h2>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {d.queues.map((x) => (
                  <Stat key={x.name} label={x.name} value={x.queued} sub={t.live.inProgress(x.active)} />
                ))}
              </div>
            </section>
            <section aria-labelledby="h-workers">
              <h2 id="h-workers" className="mb-2 font-semibold">{t.live.workers}</h2>
              <Card>
                {d.workers.length === 0 ? (
                  <Empty>{t.live.noWorkers}</Empty>
                ) : (
                  <Table head={t.live.workersHead}>
                    {d.workers.map((w) => (
                      <tr key={w.id}>
                        <td className="font-mono text-xs">{w.id}</td>
                        <td>{w.queues.join(', ')}</td>
                        <td className="font-mono text-xs">{w.codeVersion}</td>
                        <td className="whitespace-nowrap">{fmtDate(w.lastHeartbeat)}</td>
                        <td className="font-mono text-xs">{w.currentStepId ?? '-'}</td>
                        <td>{w.stuck && <Status value="failed" label={t.live.stuck} />}</td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            </section>
            <section aria-labelledby="h-running">
              <h2 id="h-running" className="mb-2 font-semibold">{t.live.running}</h2>
              <Card>
                {d.running.length === 0 ? (
                  <Empty>{t.live.nothingRunning}</Empty>
                ) : (
                  <Table head={t.live.runningHead}>
                    {d.running.map((j) => (
                      <tr key={j.id}>
                        <td className="whitespace-nowrap">{fmtDate(j.createdAt)}</td>
                        <td className="font-mono text-xs">{j.tenantId}</td>
                        <td>{j.workflowId} v{j.workflowVersion}</td>
                        <td><Status value={j.status} label={t.jobStatus[j.status]} /></td>
                        <td className="font-mono">{fmtUsd(j.totalCostUsd)}</td>
                        <td><Link to={`/trabajos/${j.id}`} className="text-accent underline">{t.common.open}</Link></td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            </section>
          </div>
        )
      )}
    </Page>
  )
}

// ---------- Conexiones ----------

export function Connections() {
  const { me, tenantId } = useCurrent()
  const { t } = useT()
  const tenants = useQuery({ queryKey: ['tenants'], queryFn: api.tenants, enabled: isPlatformAdmin(me.user.role) })
  const connect = useMutation({
    mutationFn: (scope: 'read' | 'write') => api.connectMetricool(tenantId, scope),
    onSuccess: (r) => window.location.assign(r.authorizeUrl),
  })
  if (!tenantId) return <Page title={t.nav.connections}><PickTenant /></Page>
  const tenant = isPlatformAdmin(me.user.role) ? tenants.data?.find((x) => x.id === tenantId) : me.tenant
  const conns = tenant?.connections?.filter((c) => c.provider === 'metricool')
  return (
    <Page title={t.nav.connections}>
      <Card className="max-w-xl space-y-3">
        <h2 className="text-lg font-semibold">Metricool</h2>
        <p className="text-sm text-muted">
          {t.connections.intro}
        </p>
        {conns === undefined ? (
          <Empty>{t.connections.unreadable}</Empty>
        ) : conns.length === 0 ? (
          <p><Status value="off" label={t.connections.notConnected} /></p>
        ) : (
          <ul className="space-y-1 text-sm">
            {conns.map((c) => (
              <li key={c.scope}>
                <Status value="succeeded" label={c.scope === 'read' ? t.connections.readConnected : t.connections.writeConnected} />
                {c.expiresAt && <span className="ml-2 text-muted">{t.connections.expires(fmtDate(c.expiresAt))}</span>}
              </li>
            ))}
          </ul>
        )}
        <ErrorText error={connect.error} />
        <div className="flex flex-wrap gap-2">
          {(['read', 'write'] as const).map((scope) => (
            <Button key={scope} variant={scope === 'read' ? 'primary' : 'secondary'} onClick={() => connect.mutate(scope)} disabled={connect.isPending}>
              {t.connections.connect(!!conns?.some((c) => c.scope === scope), scope)}
            </Button>
          ))}
        </div>
      </Card>
    </Page>
  )
}

// ---------- Clientes y usuarios ----------

function Users({ tenantId }: { tenantId: string }) {
  const { me } = useCurrent()
  const { t } = useT()
  const q = useQuery({ queryKey: ['users', tenantId], queryFn: () => api.tenantUsers(tenantId) })
  const add = useAction((b: CreateUserBody) => api.createTenantUser(tenantId, b))
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">{t.admin.users}</h2>
      <ErrorText error={q.error} />
      {q.isPending ? (
        <Loading />
      ) : (q.data ?? []).length === 0 ? (
        <Empty>{t.admin.noUsers}</Empty>
      ) : (
        <Table head={t.admin.usersHead}>
          {q.data!.map((u) => (
            <tr key={u.id}>
              <td>{u.email}{u.id === me.user.id && <span className="text-muted">{t.admin.you}</span>}</td>
              <td>{t.role[u.role]}</td>
              <td>{fmtDate(u.createdAt)}</td>
            </tr>
          ))}
        </Table>
      )}
      <form
        className="grid items-end gap-3 sm:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault()
          const v = formValues(e.currentTarget)
          const form = e.currentTarget
          add.mutate({ email: v.email!, password: v.password!, role: v.role as CreateUserBody['role'] }, { onSuccess: () => form.reset() })
        }}
      >
        <Field label={t.admin.email} name="email" type="email" required autoComplete="off" />
        <Field label={t.admin.initialPassword} name="password" type="password" required minLength={10} autoComplete="new-password" />
        <Select label={t.admin.role} name="role" defaultValue="reviewer">
          <option value="reviewer">{t.role.reviewer}</option>
          <option value="tenant_admin">{t.role.tenant_admin}</option>
        </Select>
        <Button type="submit" disabled={add.isPending}>
          {t.admin.invite}
        </Button>
      </form>
      <ErrorText error={add.error} />
    </Card>
  )
}

/** The tenant's monthly spend limit; empty means none (the budget gate is off, and Inicio warns). */
function LimitForm({ tenant }: { tenant: Tenant }) {
  const { t } = useT()
  const update = useAction((v: number | null) => api.updateTenant(tenant.id, { monthlyLimitUsd: v }))
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        const v = formValues(e.currentTarget).limit
        update.mutate(v ? Number(v) : null)
      }}
    >
      <Field
        label={t.admin.limitOf(tenant.name)}
        name="limit"
        type="number"
        min="0"
        step="0.01"
        defaultValue={tenant.monthlyLimitUsd ?? ''}
        placeholder={t.admin.noLimit}
        hint={tenant.monthlyLimitUsd === null ? t.admin.noLimit : fmtUsd(tenant.monthlyLimitUsd)}
      />
      <Button type="submit" variant="secondary" disabled={update.isPending}>
        {t.common.save}<span className="sr-only">{t.admin.saveLimitSr(tenant.name)}</span>
      </Button>
      <ErrorText error={update.error} />
    </form>
  )
}

function Tenants() {
  const { t } = useT()
  const q = useQuery({ queryKey: ['tenants'], queryFn: api.tenants })
  const create = useAction(api.createTenant)
  const pause = useAction(api.pause)
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">{t.admin.clients}</h2>
      <ErrorText error={q.error ?? pause.error} />
      {q.isPending ? (
        <Loading />
      ) : (
        <Table head={t.admin.tenantsHead}>
          {(q.data ?? []).map((x) => (
            <tr key={x.id}>
              <td>{x.name}</td>
              <td className="font-mono text-xs">{x.slug}</td>
              <td>
                <LimitForm tenant={x} />
              </td>
              <td>{x.paused ? <Status value="failed" label={t.admin.paused} /> : <Status value="succeeded" label={t.admin.active} />}</td>
              <td>
                <Button variant={x.paused ? 'secondary' : 'danger'} disabled={pause.isPending} onClick={() => pause.mutate({ tenantId: x.id, paused: !x.paused })}>
                  {x.paused ? t.admin.resume : t.admin.pause}<span className="sr-only"> {x.name}</span>
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <form
        className="grid items-end gap-3 sm:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault()
          const v = formValues(e.currentTarget)
          const form = e.currentTarget
          create.mutate(
            { name: v.name!, slug: v.slug!, monthlyLimitUsd: v.limit ? Number(v.limit) : null },
            { onSuccess: () => form.reset() },
          )
        }}
      >
        <Field label={t.admin.name} name="name" required />
        <Field label={t.admin.slug} name="slug" required pattern="[a-z0-9-]+" hint={t.admin.slugHint} />
        <Field label={t.admin.limit} name="limit" type="number" min="0" step="0.01" />
        <Button type="submit" disabled={create.isPending}>
          {t.admin.createClient}
        </Button>
      </form>
      <ErrorText error={create.error} />
    </Card>
  )
}

export function Clients() {
  const { me, tenantId, tenantName } = useCurrent()
  const { t } = useT()
  const admin = isPlatformAdmin(me.user.role)
  return (
    <Page title={admin ? t.nav.clients : t.admin.users}>
      <div className="space-y-6">
        {admin && <Tenants />}
        {tenantId ? (
          <>
            {admin && <p className="text-sm text-muted">{t.admin.usersOf(tenantName)}</p>}
            <Users tenantId={tenantId} />
          </>
        ) : (
          <Card><PickTenant /></Card>
        )}
      </div>
    </Page>
  )
}

// ---------- Usuarios de presencia (platform admin) ----------

export function Members() {
  const { t } = useT()
  const q = useQuery({ queryKey: ['members'], queryFn: api.members })
  const add = useAction(api.createMember)
  const plans = useQuery({ queryKey: ['plans'], queryFn: api.plans })
  const setPlan = useAction(({ id, planId }: { id: string; planId: string }) => api.setMemberPlan(id, planId))
  return (
    <Page title={t.nav.members}>
      <Card className="space-y-4">
        <p className="text-sm text-muted">{t.admin.membersHelp}</p>
        <ErrorText error={q.error || setPlan.error} />
        {q.isPending ? (
          <Loading />
        ) : (q.data ?? []).length === 0 ? (
          <Empty>{t.admin.noMembers}</Empty>
        ) : (
          <Table head={t.admin.membersHead}>
            {q.data!.map((u) => (
              <tr key={u.id}>
                <td>{u.email}</td>
                <td>{u.companies.map((c) => c.name).join(', ') || '-'}</td>
                <td>
                  <select
                    aria-label={`${t.admin.planOf} ${u.email}`}
                    className="rounded-md border border-line bg-bg px-2 py-1 text-sm"
                    value={u.planId ?? ''}
                    disabled={setPlan.isPending}
                    onChange={(e) => setPlan.mutate({ id: u.id, planId: e.target.value })}
                  >
                    {!u.planId && <option value="" />}
                    {(plans.data ?? []).map((p) => (
                      <option key={p.id} value={p.id}>{t.plan.names[p.id] ?? p.name}</option>
                    ))}
                  </select>
                </td>
                <td>{fmtDate(u.createdAt)}</td>
              </tr>
            ))}
          </Table>
        )}
        <form
          className="grid items-end gap-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault()
            const v = formValues(e.currentTarget)
            const form = e.currentTarget
            add.mutate({ email: v.email!, password: v.password! }, { onSuccess: () => form.reset() })
          }}
        >
          <Field label={t.admin.email} name="email" type="email" required autoComplete="off" />
          <Field label={t.admin.initialPassword} name="password" type="password" required minLength={10} autoComplete="new-password" />
          <Button type="submit" disabled={add.isPending}>
            {t.admin.createMember}
          </Button>
        </form>
        <ErrorText error={add.error} />
      </Card>
      <HelpRequests />
    </Page>
  )
}

/** "Que lo haga Data-Shuffle" clicks from the presence guide, newest first. */
function HelpRequests() {
  const { t, lang } = useT()
  const q = useQuery({ queryKey: ['help-requests'], queryFn: api.helpRequests })
  return (
    <Card className="mt-6 space-y-4">
      <h2 className="text-lg font-semibold">{t.admin.helpRequests}</h2>
      <p className="text-sm text-muted">{t.admin.helpHelp}</p>
      <ErrorText error={q.error} />
      {q.isPending ? (
        <Loading />
      ) : (q.data ?? []).length === 0 ? (
        <Empty>{t.admin.noHelp}</Empty>
      ) : (
        <Table head={t.admin.helpHead}>
          {q.data!.map((r) => (
            <tr key={r.id}>
              <td>{fmtDate(r.createdAt)}</td>
              <td>{r.company}</td>
              <td>{ITEMS.get(r.itemId)?.title[lang] ?? r.itemId}</td>
              <td>{r.email ?? '-'}</td>
              <td>{r.note ?? ''}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
