// "Tu plan" and "API y MCP" on Mi cuenta. Billing is a placeholder: no checkout, the plan changes by contact.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client.ts'
import type { ApiKey, ApiKeyScope, MyPlan } from '../api/types.ts'
import { fmtDate, fmtUsd, formValues } from '../format.ts'
import { useT } from '../i18n.tsx'
import { Button, Card, ErrorText, Field, Loading, Status, Table } from '../ui.tsx'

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
            <span className="text-lg font-semibold">{p.planName}</span>
            <span className="text-muted">{p.priceUsd === 0 ? t.plan.free : t.plan.perMonth(p.priceUsd)}</span>
            {p.status !== 'active' && <Status value="medium" label={`${t.plan.status}: ${p.status}`} />}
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
                <p className="font-medium">{x.name} <span className="font-normal text-muted">{x.priceUsd === 0 ? t.plan.free : t.plan.perMonth(x.priceUsd)}</span></p>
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

export function ApiAccess({ onSeePlans }: { onSeePlans: () => void }) {
  const { t } = useT()
  const plan = usePlan()
  const p: MyPlan | undefined = plan.data
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">{t.keys.title}</h2>
      <ErrorText error={plan.error} />
      {plan.isPending ? (
        <Loading />
      ) : p && !p.limits.api ? (
        <Card className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-sm">{t.keys.upsell}</p>
          <Button variant="secondary" onClick={onSeePlans}>{t.plan.seePlans}</Button>
        </Card>
      ) : p ? (
        <Keys />
      ) : null}
    </section>
  )
}

function Keys() {
  const { t } = useT()
  const qc = useQueryClient()
  const keys = useQuery({ queryKey: ['api-keys'], queryFn: api.apiKeys })
  const companies = useQuery({ queryKey: ['companies'], queryFn: api.companies })
  const [secret, setSecret] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['api-keys'] })
  const create = useMutation({ mutationFn: api.createApiKey, onSuccess: (r) => { setSecret(r.secret); void refresh() } })
  const revoke = useMutation({ mutationFn: api.revokeApiKey, onSuccess: () => { setConfirm(null); void refresh() } })
  const names = new Map((companies.data ?? []).map((c) => [c.id, c.name]))
  const origin = location.origin
  const apiBase = `${origin}/api/v1`
  const mcp = `${origin}/api/mcp`
  const cc = `claude mcp add --transport http data-shuffle ${mcp} --header "Authorization: Bearer ${t.keys.yourKey}"`
  const scopeText = (s: ApiKeyScope[]) => (s.includes('write') ? t.keys.readWrite : t.keys.read)
  const companiesText = (k: ApiKey) => (k.companyIds === null ? t.keys.all : k.companyIds.map((id) => names.get(id) ?? id).join(', '))
  return (
    <div className="space-y-4">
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
                <td>{scopeText(k.scopes)}</td>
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
            create.mutate(
              { name: v.name!, scopes: v.scope === 'write' ? ['read', 'write'] : ['read'], ...(companyIds.length > 0 && { companyIds }) },
              { onSuccess: () => form.reset() },
            )
          }}
        >
          <Field label={t.keys.name} name="name" required maxLength={80} autoComplete="off" />
          <fieldset className="text-sm">
            <legend className="text-muted">{t.keys.scope}</legend>
            <label className="mr-4 inline-flex items-center gap-2"><input type="radio" name="scope" value="read" defaultChecked />{t.keys.read}</label>
            <label className="inline-flex items-center gap-2"><input type="radio" name="scope" value="write" />{t.keys.readWrite}</label>
          </fieldset>
          {(companies.data ?? []).length > 0 && (
            <fieldset className="text-sm">
              <legend className="text-muted">{t.keys.companies}</legend>
              {companies.data!.map((c) => (
                <label key={c.id} className="mr-4 inline-flex items-center gap-2"><input type="checkbox" name="company" value={c.id} />{c.name}</label>
              ))}
            </fieldset>
          )}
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
        <div>
          <p className="mb-1 text-muted">{t.keys.claudeCode}</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-bg px-2 py-1 font-mono text-xs">{cc}</code>
            <Copy text={cc} />
          </div>
        </div>
      </Card>
    </div>
  )
}
