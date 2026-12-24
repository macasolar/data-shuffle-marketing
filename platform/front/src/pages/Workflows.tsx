import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api/client.ts'
import type { Id, WorkflowSummary } from '../api/types.ts'
import { fmtDuration, fmtInt, fmtPct, fmtUsd } from '../format.ts'
import { isAdmin, useAction, useCurrent } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { localize } from '../logic.ts'
import { Button, Card, Empty, ErrorText, Loading, Page, Select } from '../ui.tsx'

function ActiveVersion({ wf, tenantId }: { wf: WorkflowSummary; tenantId: Id }) {
  const { t } = useT()
  const [version, setVersion] = useState(wf.activeVersion ?? wf.versions.at(-1)?.version ?? 1)
  const [enabled, setEnabled] = useState(wf.enabled)
  const save = useAction(() => api.setTenantWorkflow(tenantId, wf.id, { activeVersion: version, enabled }))
  const dirty = version !== wf.activeVersion || enabled !== wf.enabled
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(undefined)
      }}
    >
      <div className="w-40">
        <Select label={t.workflows.activeVersion} value={version} onChange={(e) => setVersion(Number(e.target.value))}>
          {wf.versions.filter((v) => v.released).map((v) => (
            <option key={v.version} value={v.version}>v{v.version}</option>
          ))}
        </Select>
      </div>
      <label className="flex items-center gap-2 pb-2 text-sm">
        <input type="checkbox" className="h-4 w-4 accent-accent" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        {t.workflows.enabled}
      </label>
      <Button type="submit" disabled={!dirty || save.isPending}>{t.common.save}</Button>
      <ErrorText error={save.error} />
    </form>
  )
}

function WorkflowCard({ wf, tenantId, canEdit }: { wf: WorkflowSummary; tenantId: Id | ''; canEdit: boolean }) {
  const { t, lang } = useT()
  const text = localize(wf, wf.en, lang)
  const stats = useQuery({ queryKey: ['wfstats', wf.id, tenantId], queryFn: () => api.workflowStats(wf.id, tenantId) })
  const byVersion = new Map(stats.data?.versions.map((s) => [s.version, s]))
  const row = (label: string, f: (v: number) => string) => (
    <tr>
      <th scope="row" className="whitespace-nowrap px-2 py-2 text-left font-normal text-muted">{label}</th>
      {wf.versions.map((v) => (
        <td key={v.version} className="font-mono tabular-nums">{f(v.version)}</td>
      ))}
    </tr>
  )
  const stat = <K extends 'jobs' | 'approvalRate' | 'editRate' | 'rejectionRate' | 'avgCostUsd' | 'avgDurationMs'>(k: K, fmt: (n: number) => string) =>
    (v: number) => {
      const value = byVersion.get(v)?.[k]
      return value == null ? '-' : fmt(value)
    }
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{text.title} <span className="font-mono text-xs font-normal text-muted">{wf.id}</span></h2>
        <p className="text-sm text-muted">{text.description}</p>
      </div>
      {tenantId && canEdit && <ActiveVersion wf={wf} tenantId={tenantId} />}
      <ErrorText error={stats.error} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm [&_td]:border-b [&_td]:border-line/60 [&_td]:px-2 [&_td]:py-2">
          <caption className="sr-only">{t.workflows.compare(text.title)}</caption>
          <thead>
            <tr>
              <td />
              {wf.versions.map((v) => (
                <th key={v.version} scope="col" className="border-b border-line px-2 py-2 text-left">
                  v{v.version}
                  {v.version === wf.activeVersion && <span className="ml-1 text-xs font-normal text-accent">{t.workflows.active}</span>}
                  {!v.released && <span className="ml-1 text-xs font-normal text-muted">{t.workflows.draft}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {row(t.workflows.jobs, stat('jobs', fmtInt))}
            {row(t.workflows.approved, stat('approvalRate', fmtPct))}
            {row(t.workflows.edited, stat('editRate', fmtPct))}
            {row(t.workflows.rejected, stat('rejectionRate', fmtPct))}
            {row(t.workflows.avgCost, stat('avgCostUsd', fmtUsd))}
            {row(t.workflows.avgDuration, stat('avgDurationMs', fmtDuration))}
            <tr>
              <td />
              {wf.versions.map((v) => (
                <td key={v.version} className="space-x-3 whitespace-nowrap">
                  <Link to={`/workflows/${wf.id}/v/${v.version}`} className="text-accent underline">
                    {t.workflows.prompts}<span className="sr-only">{t.workflows.promptsSr(v.version)}</span>
                  </Link>
                  {tenantId && (
                    <Link to={`/new?workflow=${encodeURIComponent(wf.id)}&version=${v.version}`} className="text-accent underline">
                      {t.workflows.try}<span className="sr-only"> v{v.version}</span>
                    </Link>
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  )
}

export function Workflows() {
  const { me, tenantId } = useCurrent()
  const { t } = useT()
  const q = useQuery({ queryKey: ['workflows', tenantId], queryFn: () => api.workflows(tenantId) })
  return (
    <Page title={t.nav.workflows}>
      <p className="mb-4 text-sm text-muted">
        {t.workflows.intro}
      </p>
      <ErrorText error={q.error} />
      {q.isPending ? (
        <Loading />
      ) : (q.data ?? []).length === 0 ? (
        <Empty>{t.workflows.none}</Empty>
      ) : (
        <div className="space-y-4">
          {q.data!.map((wf) => (
            <WorkflowCard key={wf.id} wf={wf} tenantId={tenantId} canEdit={isAdmin(me.user.role)} />
          ))}
        </div>
      )}
    </Page>
  )
}

export function WorkflowVersion() {
  const { id = '', v = '' } = useParams()
  const { t } = useT()
  const q = useQuery({ queryKey: ['wfversion', id, v], queryFn: () => api.workflowVersion(id, Number(v)) })
  const d = q.data
  return (
    <Page title={`${id} v${v}`} actions={<Link to="/workflows" className="text-sm text-accent underline">{t.workflows.back}</Link>}>
      <ErrorText error={q.error} />
      {q.isPending ? (
        <Loading />
      ) : (
        d && (
          <div className="space-y-4">
            {d.notes && (
              <Card>
                <h2 className="mb-2 font-semibold">{t.common.notes}</h2>
                <p className="whitespace-pre-wrap text-sm">{d.notes}</p>
              </Card>
            )}
            <Card>
              <h2 className="mb-2 font-semibold">workflow.yaml</h2>
              <pre className="overflow-auto font-mono text-xs">{d.yaml}</pre>
            </Card>
            {d.prompts.map((p) => (
              <Card key={p.path}>
                <h2 className="mb-2 font-mono text-sm font-semibold">{p.path}</h2>
                <pre className="whitespace-pre-wrap font-mono text-xs">{p.content}</pre>
              </Card>
            ))}
          </div>
        )
      )}
    </Page>
  )
}
