// "Historial": every change to the company's information (undoable) and the saved versions (compare, restore).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client.ts'
import type { ApiChange, DecisionStatus, DiffItem } from '../api/types.ts'
import { fmtDate } from '../format.ts'
import { isPlatformAdmin, useCurrent } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Button, Card, ErrorText, Field, Loading, Page, PickTenant, Select, Status, Table, TextArea } from '../ui.tsx'

const LIMIT = 80

function Value({ v }: { v: string | null }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  if (v === null || v === '') return <span className="text-muted">{t.keys.empty_value}</span>
  if (v.length <= LIMIT) return <span className="break-words">{v}</span>
  return (
    <span className="break-words">
      {open ? v : `${v.slice(0, LIMIT)}...`}{' '}
      <button type="button" className="text-accent underline" onClick={() => setOpen(!open)}>{open ? t.keys.collapse : t.keys.expand}</button>
    </span>
  )
}

const PAGE = 20
/** A decision change stores JSON of {title, body, status}; show it as text. */
const decisionText = (v: string | null) => {
  if (v === null) return null
  try { const d = JSON.parse(v) as { title: string; body: string; status: string }; return `[${d.status}] ${d.title}${d.body ? `: ${d.body}` : ''}` } catch { return v }
}

function Changes({ companyId }: { companyId: string }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [actor, setActor] = useState('')
  const [extra, setExtra] = useState<ApiChange[]>([])
  const [more, setMore] = useState(true)
  const [confirm, setConfirm] = useState<string | null>(null)
  const plan = useQuery({ queryKey: ['my-plan'], queryFn: api.myPlan })
  const days = plan.data?.limits.historyDays
  const first = useQuery({ queryKey: ['api-changes', companyId, actor], queryFn: () => api.apiChanges(companyId, undefined, PAGE, actor || undefined) })
  const all = [...(first.data ?? []), ...extra]
  const hasMore = more && (extra.length > 0 ? extra.length % PAGE === 0 : (first.data?.length ?? 0) >= PAGE)
  const load = useMutation({
    mutationFn: () => api.apiChanges(companyId, all[all.length - 1]!.at, PAGE, actor || undefined),
    onSuccess: (r) => { setExtra([...extra, ...r]); if (r.length < PAGE) setMore(false) },
  })
  const undo = useMutation({
    mutationFn: (id: string) => api.undoApiChange(companyId, id),
    onSuccess: () => { setConfirm(null); setExtra([]); setMore(true); void qc.invalidateQueries({ queryKey: ['api-changes', companyId] }) },
    onError: () => setConfirm(null),
  })
  const kind = { value: t.keys.kindValue, status: t.keys.kindStatus, note: t.keys.kindNote, file: t.keys.kindFile, context: t.keys.kindContext, decision: t.keys.kindDecision }
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">{t.keys.historyTitle}</h2>
      <p className="text-sm text-muted">{t.keys.historyHelp}</p>
      {days !== undefined && <p className="text-sm text-muted">{days === null ? t.history.keepAll : t.history.keepDays(days)}</p>}
      <label className="block text-sm">
        <span className="text-muted">{t.history.filter}</span>{' '}
        <select
          className="rounded-md border border-line bg-surface px-2 py-1"
          value={actor}
          onChange={(e) => { setActor(e.target.value); setExtra([]); setMore(true); setConfirm(null) }}
        >
          {Object.entries(t.history.filters).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <ErrorText error={first.error || load.error || undo.error} />
      {first.isPending ? (
        <Loading />
      ) : all.length === 0 ? (
        <p className="text-sm text-muted">{t.keys.historyEmpty}</p>
      ) : (
        <Table head={t.keys.historyHead}>
          {all.map((c) => (
            <tr key={c.id} className="align-top">
              <td className="whitespace-nowrap">{fmtDate(c.at)}</td>
              <td>
                <div>{c.actor.label}</div>
                <div className="text-xs text-muted">{t.history.actorType[c.actor.type]}</div>
              </td>
              <td>{c.taskName}{c.fieldName ? ` / ${c.fieldName}` : ` (${kind[c.kind]})`}</td>
              <td><Value v={c.kind === 'decision' ? decisionText(c.oldValue) : c.oldValue} /></td>
              <td><Value v={c.kind === 'decision' ? decisionText(c.newValue) : c.newValue} /></td>
              <td className="whitespace-nowrap">
                {c.undoneAt ? (
                  <Status value="rejected" label={t.keys.undone} />
                ) : confirm === c.id ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-xs">{t.keys.undoAsk}</span>
                    <Button variant="danger" disabled={undo.isPending} onClick={() => undo.mutate(c.id)}>{t.keys.undoYes}</Button>
                    <Button variant="secondary" onClick={() => setConfirm(null)}>{t.keys.cancel}</Button>
                  </span>
                ) : (
                  <Button variant="secondary" aria-label={`${t.keys.undo} ${c.taskName}${c.fieldName ? ` / ${c.fieldName}` : ''}`} onClick={() => setConfirm(c.id)}>{t.keys.undo}</Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      {hasMore && <Button variant="secondary" disabled={load.isPending} onClick={() => load.mutate()}>{t.keys.loadMore}</Button>}
    </Card>
  )
}

const itemName = (i: DiffItem) => `${i.taskName}${i.fieldName ? ` / ${i.fieldName}` : ''}`

function Versions({ companyId, owner }: { companyId: string; owner: boolean }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [cmp, setCmp] = useState<{ from: string; to: string } | null>(null)
  const [restoring, setRestoring] = useState<string | null>(null)
  const [section, setSection] = useState('')
  const [restored, setRestored] = useState<number | null>(null)
  const versions = useQuery({ queryKey: ['versions', companyId], queryFn: () => api.versions(companyId) })
  const diff = useQuery({ queryKey: ['version-diff', companyId, cmp?.from, cmp?.to], queryFn: () => api.versionDiff(companyId, cmp!.from, cmp!.to), enabled: !!cmp })
  const forRestore = useQuery({ queryKey: ['version-diff', companyId, restoring, 'current'], queryFn: () => api.versionDiff(companyId, restoring!, 'current'), enabled: !!restoring })
  const create = useMutation({ mutationFn: (name: string) => api.createVersion(companyId, name), onSuccess: () => qc.invalidateQueries({ queryKey: ['versions', companyId] }) })
  const restore = useMutation({
    mutationFn: () => api.restoreVersion(companyId, restoring!, section || undefined),
    onSuccess: (r) => { setRestoring(null); setSection(''); setRestored(r.changed); setCmp(null); void qc.invalidateQueries() },
  })
  const list = versions.data ?? []
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">{t.history.tabVersions}</h2>
      <p className="text-sm text-muted">{t.history.intro}</p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget
          const name = String(new FormData(form).get('name') ?? '').trim()
          if (name) create.mutate(name, { onSuccess: () => form.reset() })
        }}
      >
        <Field label={t.history.saveName} name="name" required maxLength={80} autoComplete="off" />
        <Button type="submit" disabled={create.isPending}>{t.history.save}</Button>
      </form>
      {restored !== null && <p role="status" className="text-sm">{t.history.restored(restored)}</p>}
      <ErrorText error={versions.error || create.error || restore.error} />
      {versions.isPending ? (
        <Loading />
      ) : list.length === 0 ? (
        <p className="text-sm text-muted">{t.history.empty}</p>
      ) : (
        <Table head={t.history.head}>
          {list.map((v) => (
            <tr key={v.id} className="align-top">
              <td>{v.name}</td>
              <td>{t.history.kinds[v.kind] ?? v.kind}</td>
              <td className="whitespace-nowrap">{fmtDate(v.createdAt)}</td>
              <td>{v.createdBy?.email ?? t.history.system}</td>
              <td>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="secondary" aria-label={`${t.history.compareNow} ${v.name}`} onClick={() => setCmp({ from: v.id, to: 'current' })}>{t.history.compareNow}</Button>
                  <select
                    aria-label={t.history.compareWith(v.name)}
                    className="rounded-md border border-line bg-surface px-2 py-1 text-sm"
                    value=""
                    onChange={(e) => e.target.value && setCmp({ from: v.id, to: e.target.value })}
                  >
                    <option value="">{t.history.pick}</option>
                    {list.filter((o) => o.id !== v.id).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                  {owner && <Button variant="danger" aria-label={`${t.history.restore} ${v.name}`} onClick={() => { setRestoring(v.id); setSection(''); setRestored(null) }}>{t.history.restore}</Button>}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {!owner && <p className="text-xs text-muted">{t.history.ownersOnly}</p>}
      {restoring && (
        <div className="space-y-2 rounded-lg border border-line bg-bg p-4">
          <p className="font-medium">{t.history.restore}: {list.find((v) => v.id === restoring)?.name}</p>
          <label className="block text-sm">
            <span className="text-muted">{t.history.restoreWhat}</span>{' '}
            <select className="rounded-md border border-line bg-surface px-2 py-1" value={section} onChange={(e) => setSection(e.target.value)}>
              <option value="">{t.history.whole}</option>
              {(forRestore.data?.sections ?? []).map((s) => <option key={s.sectionId} value={s.sectionId}>{s.sectionName}</option>)}
            </select>
          </label>
          <p className="text-sm">{t.history.restoreAsk}</p>
          <div className="flex gap-2">
            <Button variant="danger" disabled={restore.isPending} onClick={() => restore.mutate()}>{t.history.restoreYes}</Button>
            <Button variant="secondary" onClick={() => setRestoring(null)}>{t.history.cancel}</Button>
          </div>
        </div>
      )}
      {cmp && (
        <div className="space-y-3 border-t border-line pt-3">
          <ErrorText error={diff.error} />
          {diff.isPending ? (
            <Loading />
          ) : diff.data && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="min-w-0 flex-1 font-medium">{t.history.diffTitle(diff.data.from.name, diff.data.to?.name ?? t.history.now)}</h3>
                <Button variant="secondary" onClick={() => setCmp(null)}>{t.history.closeDiff}</Button>
              </div>
              {diff.data.sections.length === 0 && <p className="text-sm text-muted">{t.history.noDiff}</p>}
              {diff.data.sections.map((s) => (
                <div key={s.sectionId} className="space-y-1">
                  <h4 className="text-sm font-medium">{s.sectionName}</h4>
                  <Table head={t.history.diffHead}>
                    {s.items.map((i, n) => (
                      <tr key={n} className="align-top">
                        <td>{itemName(i)}</td>
                        <td><Value v={i.before} /></td>
                        <td><Value v={i.after} /></td>
                      </tr>
                    ))}
                  </Table>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </Card>
  )
}

type DecisionForm = { title: string; body: string; status: DecisionStatus }

function DecisionEditor({ initial, busy, onSave, onCancel }: { initial: DecisionForm; busy: boolean; onSave: (f: DecisionForm) => void; onCancel?: () => void }) {
  const { t } = useT()
  const [f, setF] = useState(initial)
  return (
    <form className="space-y-2 rounded-lg border border-line bg-bg p-4" onSubmit={(e) => { e.preventDefault(); if (f.title.trim()) onSave({ ...f, title: f.title.trim() }) }}>
      <Field label={t.decisions.titleLabel} required maxLength={200} autoComplete="off" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <TextArea label={t.decisions.bodyLabel} maxLength={5000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
      <Select label={t.decisions.statusLabel} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as DecisionStatus })}>
        {Object.entries(t.decisions.statuses).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Select>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{t.decisions.save}</Button>
        {onCancel && <Button type="button" variant="secondary" onClick={onCancel}>{t.decisions.cancel}</Button>}
      </div>
    </form>
  )
}

function Decisions({ companyId }: { companyId: string }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [editing, setEditing] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const list = useQuery({ queryKey: ['decisions', companyId], queryFn: () => api.decisions(companyId) })
  const done = () => { setEditing(null); setConfirm(null); void qc.invalidateQueries({ queryKey: ['decisions', companyId] }); void qc.invalidateQueries({ queryKey: ['api-changes', companyId] }) }
  const add = useMutation({ mutationFn: (f: DecisionForm) => api.addDecision(companyId, f), onSuccess: done })
  const update = useMutation({ mutationFn: (v: { id: string; body: Partial<DecisionForm> }) => api.updateDecision(companyId, v.id, v.body), onSuccess: done })
  const remove = useMutation({ mutationFn: (id: string) => api.deleteDecision(companyId, id), onSuccess: done })
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">{t.decisions.title}</h2>
      <p className="text-sm text-muted">{t.decisions.help}</p>
      <details>
        <summary className="cursor-pointer text-sm text-accent">{t.decisions.add}</summary>
        <div className="mt-2"><DecisionEditor key={add.submittedAt} initial={{ title: '', body: '', status: 'decided' }} busy={add.isPending} onSave={(f) => add.mutate(f)} /></div>
      </details>
      <ErrorText error={list.error || add.error || update.error || remove.error} />
      {list.isPending ? (
        <Loading />
      ) : (list.data ?? []).length === 0 ? (
        <p className="text-sm text-muted">{t.decisions.empty}</p>
      ) : (
        <ul className="space-y-3">
          {(list.data ?? []).map((d) => (
            <li key={d.id} className="rounded-lg border border-line p-3">
              {editing === d.id ? (
                <DecisionEditor initial={d} busy={update.isPending} onSave={(f) => update.mutate({ id: d.id, body: f })} onCancel={() => setEditing(null)} />
              ) : (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-medium ${d.status === 'rejected' ? 'line-through text-muted' : ''}`}>{d.title}</span>
                    <Status value={d.status === 'rejected' ? 'rejected' : d.status === 'decided' ? 'done' : 'pending'} label={t.decisions.statuses[d.status]} />
                  </div>
                  {d.body && <p className="whitespace-pre-wrap break-words text-sm">{d.body}</p>}
                  <p className="text-xs text-muted">{fmtDate(d.at)} {t.decisions.by(d.createdBy)}</p>
                  {confirm === d.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs">{t.decisions.deleteAsk}</span>
                      <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(d.id)}>{t.decisions.deleteYes}</Button>
                      <Button variant="secondary" onClick={() => setConfirm(null)}>{t.decisions.cancel}</Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" aria-label={`${t.decisions.edit} ${d.title}`} onClick={() => setEditing(d.id)}>{t.decisions.edit}</Button>
                      {d.status !== 'rejected' && <Button variant="secondary" aria-label={`${t.decisions.reject} ${d.title}`} disabled={update.isPending} onClick={() => update.mutate({ id: d.id, body: { status: 'rejected' } })}>{t.decisions.reject}</Button>}
                      <Button variant="danger" aria-label={`${t.decisions.delete} ${d.title}`} onClick={() => setConfirm(d.id)}>{t.decisions.delete}</Button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export default function History() {
  const { t } = useT()
  const { me, tenantId } = useCurrent()
  const [tab, setTab] = useState<'changes' | 'versions' | 'decisions'>('changes')
  const team = useQuery({ queryKey: ['team', tenantId], queryFn: () => api.team(tenantId), enabled: !!tenantId })
  const owner = isPlatformAdmin(me.user.role) || team.data?.members.some((m) => m.userId === me.user.id && m.role === 'owner') === true
  if (!tenantId) return <Page title={t.history.title}><PickTenant /></Page>
  return (
    <Page title={t.history.title}>
      <div className="space-y-4">
        <div role="tablist" aria-label={t.history.tabs} className="flex gap-2">
          {(['changes', 'versions', 'decisions'] as const).map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              className={`rounded-md border px-3 py-1.5 text-sm ${tab === k ? 'border-accent text-accent' : 'border-line hover:border-accent'}`}
              onClick={() => setTab(k)}
            >
              {k === 'changes' ? t.history.tabChanges : k === 'versions' ? t.history.tabVersions : t.history.tabDecisions}
            </button>
          ))}
        </div>
        {tab === 'changes' ? <Changes companyId={tenantId} /> : tab === 'versions' ? <Versions companyId={tenantId} owner={owner} /> : <Decisions companyId={tenantId} />}
      </div>
    </Page>
  )
}
