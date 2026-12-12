// "Tu plan" on Mi cuenta and the "API y MCP" page. Billing is a placeholder: no checkout, the plan changes by contact.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { ApiKey, MyPlan } from '../api/types.ts'
import { fmtDate, fmtUsd, formValues } from '../format.ts'
import { useT } from '../i18n.tsx'
import { Button, Card, ErrorText, Field, Loading, Page, Status, Table } from '../ui.tsx'

const usePlan = () => useQuery({ queryKey: ['my-plan'], queryFn: api.myPlan })

function Copy({ text }: { text: string }) {
  const { t } = useT()
  const [done, setDone] = useState(false)
  return (
    <Button
      variant="secondary"
      onClick={() => {
        void navigator.clipboard?.writeText(text)
        setDone(true)
      }}
    >
      {done ? t.keys.copied : t.keys.copy}
    </Button>
  )
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-4 py-1.5 text-sm">
    <dt className="text-muted">{k}</dt>
    <dd>{v}</dd>
  </div>
)

export function PlanCard({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const { t } = useT()
  const q = usePlan()
  const plans = useQuery({ queryKey: ['plans'], queryFn: api.plans, enabled: open })
  const p = q.data
  const cap = (n: number | null) => (n === null ? t.plan.noCap : String(n))
  return (
    <Card className="mb-6 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">{t.plan.title}</h2>
        <Button className="ml-auto" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t.plan.close : t.plan.change}
        </Button>
      </div>
      <ErrorText error={q.error} />
      {q.isPending ? (
        <Loading />
      ) : p ? (
        <>
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-semibold">{t.plan.names[p.planId] ?? p.planName}</span>
            <span className="text-muted">{p.priceUsd === 0 ? t.plan.free : t.plan.perMonth(p.priceUsd)}</span>
            {p.status !== 'active' && <Status value="medium" label={`${t.plan.status}: ${t.plan.statuses[p.status] ?? p.status}`} />}
            {p.unlimited && <Status value="succeeded" label={t.plan.unlimited} />}
          </p>
          <dl className="divide-y divide-line/60">
            <Row k={t.plan.companies} v={t.plan.companiesOf(p.usage.companies, p.limits.maxCompanies)} />
            <Row k={t.plan.people} v={cap(p.limits.maxPeople)} />
            <Row k={t.plan.apiMcp} v={p.limits.api || p.limits.mcp ? t.plan.yes : t.plan.no} />
            {p.limits.api && <Row k={t.plan.daily} v={cap(p.limits.apiDailyRequests)} />}
            <Row k={t.plan.ai} v={t.plan.aiOf(fmtUsd(p.usage.aiSpentUsd), p.usage.aiLimitUsd === null ? null : fmtUsd(p.usage.aiLimitUsd))} />
          </dl>
        </>
      ) : null}
      {open && (
        <div className="space-y-3 border-t border-line pt-4">
          <ErrorText error={plans.error} />
          <ul className="grid gap-2 sm:grid-cols-2">
            {(plans.data ?? []).map((x) => (
              <li key={x.id} className={`rounded-md border p-3 text-sm ${x.id === p?.planId ? 'border-accent' : 'border-line'}`}>
                <p className="font-medium">{t.plan.names[x.id] ?? x.name} <span className="font-normal text-muted">{x.priceUsd === 0 ? t.plan.free : t.plan.perMonth(x.priceUsd)}</span></p>
                <p className="text-muted">
                  {t.plan.companies}: {cap(x.limits.maxCompanies)} · {t.plan.people}: {cap(x.limits.maxPeople)} · {t.plan.apiMcp}: {x.limits.api ? t.plan.yes : t.plan.no}
                </p>
                {x.id === p?.planId && <p className="mt-1 text-xs text-accent">{t.plan.current}</p>}
              </li>
            ))}
          </ul>
          <p className="text-sm">{t.plan.soon}</p>
          <p className="text-sm text-muted">{t.plan.contact}</p>
        </div>
      )}
    </Card>
  )
}

/** The "API y MCP" page: keys, and how to connect them. */
export default function ApiPage() {
  const { t } = useT()
  const plan = usePlan()
  const p: MyPlan | undefined = plan.data
  return (
    <Page title={t.keys.title}>
      <ErrorText error={plan.error} />
      {plan.isPending ? (
        <Loading />
      ) : p && !p.limits.api ? (
        <Card className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-sm">{t.keys.upsell}</p>
          <Link to="/presencia/cuenta" className="text-sm text-accent underline">{t.plan.seePlans}</Link>
        </Card>
      ) : p ? (
        <Keys />
      ) : null}
    </Page>
  )
}

function Snippet({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <p className="mb-1 font-medium">{title}</p>
      <div className="flex flex-wrap items-start gap-2">
        <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap break-all rounded bg-bg px-2 py-1 font-mono text-xs">{text}</pre>
        <Copy text={text} />
      </div>
    </div>
  )
}

/** "Conecta tu asistente de IA": plain steps for people who will never see a key. */
function Connect({ mcp }: { mcp: string }) {
  const { t } = useT()
  const steps = (title: string, list: string[]) => (
    <div>
      <h4 className="mb-1 font-medium">{title}</h4>
      <ol className="list-decimal space-y-1 pl-5">{list.map((s) => <li key={s}>{s}</li>)}</ol>
    </div>
  )
  return (
    <Card className="space-y-4 text-sm">
      <h2 className="text-lg font-semibold">{t.connect.title}</h2>
      <p>{t.connect.intro}</p>
      <Snippet title={t.connect.urlLabel} text={mcp} />
      {steps(t.connect.claudeTitle, t.connect.claudeSteps)}
      {steps(t.connect.chatgptTitle, t.connect.chatgptSteps)}
      <div>
        <h4 className="mb-1 font-medium">{t.connect.otherTitle}</h4>
        <p>{t.connect.other}</p>
      </div>
      <div>
        <h4 className="mb-1 font-medium">{t.connect.askTitle}</h4>
        <ul className="list-disc space-y-1 pl-5">{t.connect.asks.map((s) => <li key={s}>{s}</li>)}</ul>
      </div>
    </Card>
  )
}

function Connections({ names }: { names: Map<string, string> }) {
  const { t } = useT()
  const qc = useQueryClient()
  const list = useQuery({ queryKey: ['oauth-connections'], queryFn: api.oauthConnections })
  const [confirm, setConfirm] = useState<string | null>(null)
  const off = useMutation({ mutationFn: api.oauthDisconnect, onSuccess: () => { setConfirm(null); void qc.invalidateQueries({ queryKey: ['oauth-connections'] }) } })
  return (
    <Card className="space-y-3">
      <h3 className="font-medium">{t.connect.appsTitle}</h3>
      <ErrorText error={list.error || off.error} />
      {list.isPending ? (
        <Loading />
      ) : (list.data ?? []).length === 0 ? (
        <p className="text-sm text-muted">{t.connect.appsEmpty}</p>
      ) : (
        <Table head={t.connect.appsHead}>
          {list.data!.map((c) => (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td>{c.companyIds === null ? t.keys.all : c.companyIds.map((id) => names.get(id) ?? id).join(', ')}</td>
              <td>{c.lastUsedAt ? fmtDate(c.lastUsedAt) : t.keys.never}</td>
              <td>{fmtDate(c.createdAt)}</td>
              <td className="whitespace-nowrap">
                {confirm === c.id ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-xs">{t.connect.disconnectAsk}</span>
                    <Button variant="danger" disabled={off.isPending} onClick={() => off.mutate(c.id)}>{t.connect.disconnectYes}</Button>
                    <Button variant="secondary" onClick={() => setConfirm(null)}>{t.keys.cancel}</Button>
                  </span>
                ) : (
                  <Button variant="danger" aria-label={`${t.connect.disconnect} ${c.name}`} onClick={() => setConfirm(c.id)}>{t.connect.disconnect}</Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

function Keys() {
  const { t } = useT()
  const qc = useQueryClient()
  const keys = useQuery({ queryKey: ['api-keys'], queryFn: api.apiKeys })
  const companies = useQuery({ queryKey: ['companies'], queryFn: api.companies })
  const [secret, setSecret] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [some, setSome] = useState(false)
  const [pickError, setPickError] = useState(false)
  const refresh = () => qc.invalidateQueries({ queryKey: ['api-keys'] })
  const create = useMutation({ mutationFn: api.createApiKey, onSuccess: (r) => { setSecret(r.secret); void refresh() } })
  const revoke = useMutation({ mutationFn: api.revokeApiKey, onSuccess: () => { setConfirm(null); void refresh() } })
  const names = new Map((companies.data ?? []).map((c) => [c.id, c.name]))
  const origin = location.origin
  const apiBase = `${origin}/api/v1`
  const mcp = `${origin}/api/mcp`
  const key = t.keys.yourKey
  const cc = `claude mcp add --transport http data-shuffle ${mcp} --header "Authorization: Bearer ${key}"`
  const desktop = JSON.stringify({ mcpServers: { 'data-shuffle': { command: 'npx', args: ['-y', 'mcp-remote', mcp, '--header', 'Authorization:${AUTH}'], env: { AUTH: `Bearer ${key}` } } } }, null, 2)
  const generic = JSON.stringify({ mcpServers: { 'data-shuffle': { url: mcp, headers: { Authorization: `Bearer ${key}` } } } }, null, 2)
  const curl = `curl -H "Authorization: Bearer ${key}" ${apiBase}/companies`
  const companiesText = (k: ApiKey) => (k.companyIds === null ? t.keys.all : k.companyIds.map((id) => names.get(id) ?? id).join(', '))
  return (
    <div className="space-y-4">
      <Connect mcp={mcp} />
      <Connections names={names} />
      <h2 className="pt-4 text-lg font-semibold">{t.connect.devTitle}</h2>
      <p className="text-sm text-muted">{t.keys.help}</p>
      {secret && (
        <div role="status" className="space-y-2 rounded-lg border border-accent bg-accent/10 p-4">
          <p className="font-medium">{t.keys.secretTitle}</p>
          <p className="text-sm">{t.keys.secretWarn}</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-bg px-2 py-1 font-mono text-sm">{secret}</code>
            <Copy text={secret} />
          </div>
          <Button onClick={() => setSecret(null)}>{t.keys.done}</Button>
        </div>
      )}
      <Card className="space-y-3">
        <ErrorText error={keys.error || revoke.error} />
        {keys.isPending ? (
          <Loading />
        ) : (keys.data ?? []).length === 0 ? (
          <p className="text-sm text-muted">{t.keys.empty}</p>
        ) : (
          <Table head={t.keys.head}>
            {keys.data!.map((k) => (
              <tr key={k.id}>
                <td>{k.name}</td>
                <td className="font-mono">{k.prefix}...</td>
                <td>{k.scopes.includes('write') ? t.keys.readWrite : t.keys.read}</td>
                <td>{companiesText(k)}</td>
                <td>{k.lastUsedAt ? fmtDate(k.lastUsedAt) : t.keys.never}</td>
                <td>{fmtDate(k.createdAt)}</td>
                <td className="whitespace-nowrap">
                  {k.revokedAt ? (
                    <Status value="rejected" label={t.keys.revoked} />
                  ) : confirm === k.id ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-xs">{t.keys.revokeAsk}</span>
                      <Button variant="danger" disabled={revoke.isPending} onClick={() => revoke.mutate(k.id)}>{t.keys.revokeYes}</Button>
                      <Button variant="secondary" onClick={() => setConfirm(null)}>{t.keys.cancel}</Button>
                    </span>
                  ) : (
                    <Button variant="danger" aria-label={`${t.keys.revoke} ${k.name}`} onClick={() => setConfirm(k.id)}>{t.keys.revoke}</Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Card>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            const form = e.currentTarget
            const v = formValues(form)
            const companyIds = new FormData(form).getAll('company').map(String)
            setPickError(some && companyIds.length === 0)
            if (some && companyIds.length === 0) return
            // Write tools are not built yet, so every key is read-only for now.
            create.mutate(
              { name: v.name!, scopes: ['read'], ...(some && { companyIds }) },
              { onSuccess: () => { form.reset(); setSome(false) } },
            )
          }}
        >
          <Field label={t.keys.name} name="name" required maxLength={80} autoComplete="off" />
          <fieldset className="space-y-1 text-sm">
            <legend className="text-muted">{t.keys.companies}</legend>
            <label className="flex items-center gap-2"><input type="radio" name="reach" checked={!some} onChange={() => setSome(false)} />{t.keys.allCompanies}</label>
            <label className="flex items-center gap-2"><input type="radio" name="reach" checked={some} onChange={() => setSome(true)} />{t.keys.someCompanies}</label>
            {some && (
              <div className="ml-6 flex flex-wrap gap-x-4 gap-y-1">
                {(companies.data ?? []).map((c) => (
                  <label key={c.id} className="inline-flex items-center gap-2"><input type="checkbox" name="company" value={c.id} />{c.name}</label>
                ))}
              </div>
            )}
          </fieldset>
          <p className="text-xs text-muted">{t.keys.readOnly}</p>
          <ErrorText error={pickError && new Error(t.keys.pickOne)} />
          <ErrorText error={create.error} />
          <Button type="submit" disabled={create.isPending}>{t.keys.create}</Button>
        </form>
      </Card>
      <Card className="space-y-3 text-sm">
        <h3 className="font-medium">{t.keys.endpoints}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-12 text-muted">{t.keys.apiBase}</span>
          <code className="min-w-0 flex-1 break-all font-mono">{apiBase}</code>
          <a className="text-accent underline" href={`${apiBase}/docs`} target="_blank" rel="noreferrer">{t.keys.docs}</a>
          <Copy text={apiBase} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-12 text-muted">{t.keys.mcp}</span>
          <code className="min-w-0 flex-1 break-all font-mono">{mcp}</code>
          <Copy text={mcp} />
        </div>
      </Card>
      <Card className="space-y-4 text-sm">
        <h3 className="font-medium">{t.keys.howTitle}</h3>
        <ol className="list-decimal space-y-1 pl-5">
          {t.keys.howSteps.map((s) => <li key={s}>{s}</li>)}
        </ol>
        <Snippet title={t.keys.claudeCode} text={cc} />
        <p className="text-muted">{t.keys.desktopHelp}</p>
        <Snippet title={t.keys.desktop} text={desktop} />
        <Snippet title={t.keys.generic} text={generic} />
        <Snippet title={t.keys.curl} text={curl} />
        <p className="text-muted">{t.keys.tools}</p>
      </Card>
    </div>
  )
}
