// "Historial": every change to the company's information (undoable) and the saved versions (compare, restore).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client.ts'
import type { ApiChange, DiffItem } from '../api/types.ts'
import { fmtDate } from '../format.ts'
import { isPlatformAdmin, useCurrent } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Button, Card, ErrorText, Field, Loading, Page, PickTenant, Status, Table } from '../ui.tsx'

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
  const kind = { value: t.keys.kindValue, status: t.keys.kindStatus, note: t.keys.kindNote, file: t.keys.kindFile, context: t.keys.kindContext }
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
              <td><Value v={c.oldValue} /></td>
              <td><Value v={c.newValue} /></td>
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

export default function History() {
  const { t } = useT()
  const { me, tenantId } = useCurrent()
  const [tab, setTab] = useState<'changes' | 'versions'>('changes')
  const team = useQuery({ queryKey: ['team', tenantId], queryFn: () => api.team(tenantId), enabled: !!tenantId })
  const owner = isPlatformAdmin(me.user.role) || team.data?.members.some((m) => m.userId === me.user.id && m.role === 'owner') === true
  if (!tenantId) return <Page title={t.history.title}><PickTenant /></Page>
  return (
    <Page title={t.history.title}>
      <div className="space-y-4">
        <div role="tablist" aria-label={t.history.tabs} className="flex gap-2">
          {(['changes', 'versions'] as const).map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              className={`rounded-md border px-3 py-1.5 text-sm ${tab === k ? 'border-accent text-accent' : 'border-line hover:border-accent'}`}
              onClick={() => setTab(k)}
            >
              {k === 'changes' ? t.history.tabChanges : t.history.tabVersions}
            </button>
          ))}
        </div>
        {tab === 'changes' ? <Changes companyId={tenantId} /> : <Versions companyId={tenantId} owner={owner} />}
      </div>
    </Page>
  )
}
