import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { CostGroupBy } from '../api/types.ts'
import { fmtInt, fmtUsd, todayPa } from '../format.ts'
import { useT } from '../i18n.tsx'
import { useCurrent } from '../hooks.ts'
import { Card, Empty, ErrorText, Field, Loading, Page, Select, Stat, Table } from '../ui.tsx'

const monthStart = () => `${todayPa().slice(0, 8)}01`

function Range({ from, to, set }: { from: string; to: string; set: (r: { from: string; to: string }) => void }) {
  const { t } = useT()
  return (
    <>
      <Field label={t.insights.from} type="date" value={from} max={to} onChange={(e) => set({ from: e.target.value, to })} />
      <Field label={t.insights.to} type="date" value={to} min={from} onChange={(e) => set({ from, to: e.target.value })} />
    </>
  )
}

export function Costs() {
  const { tenantId } = useCurrent()
  const { t } = useT()
  const [range, setRange] = useState({ from: monthStart(), to: todayPa() })
  const [groupBy, setGroupBy] = useState<CostGroupBy>('day')
  const q = useQuery({ queryKey: ['costs', tenantId, range.from, range.to, groupBy], queryFn: () => api.costs({ tenantId, ...range, groupBy }) })
  const max = Math.max(0, ...(q.data?.rows.map((r) => r.amountUsd) ?? []))
  return (
    <Page title={t.nav.costs}>
      <Card className="mb-4 grid gap-3 sm:grid-cols-3">
        <Range {...range} set={setRange} />
        <Select label={t.insights.groupBy} value={groupBy} onChange={(e) => setGroupBy(e.target.value as CostGroupBy)}>
          {Object.entries(t.insights.group).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </Select>
      </Card>
      <ErrorText error={q.error} />
      {q.isPending ? (
        <Loading />
      ) : (
        q.data && (
          <div className="space-y-4">
            <div className="max-w-xs"><Stat label={t.insights.total} value={fmtUsd(q.data.totalUsd)} /></div>
            <Card>
              {q.data.rows.length === 0 ? (
                <Empty>{t.insights.noCosts}</Empty>
              ) : (
                <Table head={[t.insights.group[groupBy], ...t.insights.costHead]}>
                  {q.data.rows.map((r) => (
                    <tr key={r.key}>
                      <td className="whitespace-nowrap font-mono text-xs">{r.key}</td>
                      <td className="whitespace-nowrap font-mono tabular-nums">{fmtUsd(r.amountUsd)}</td>
                      <td className="font-mono tabular-nums">{r.jobs === undefined ? '-' : fmtInt(r.jobs)}</td>
                      <td className="font-mono tabular-nums">{r.tokensIn === undefined ? '-' : fmtInt(r.tokensIn)}</td>
                      <td className="font-mono tabular-nums">{r.tokensOut === undefined ? '-' : fmtInt(r.tokensOut)}</td>
                      <td className="w-1/3 min-w-24" aria-hidden>
                        <div className="h-2 rounded bg-accent" style={{ width: `${max ? (r.amountUsd / max) * 100 : 0}%` }} />
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          </div>
        )
      )}
    </Page>
  )
}

/** Pieces and versions ranked by leads, then clicks: what brings customers, not likes. */
export function Results() {
  const { tenantId } = useCurrent()
  const { t } = useT()
  const [range, setRange] = useState({ from: monthStart(), to: todayPa() })
  const q = useQuery({ queryKey: ['results', tenantId, range.from, range.to], queryFn: () => api.results({ tenantId, ...range }) })
  const rank = <T extends { leads: number; clicks: number }>(xs: T[]) => [...xs].sort((a, b) => b.leads - a.leads || b.clicks - a.clicks)
  return (
    <Page title={t.nav.results}>
      <Card className="mb-4 grid gap-3 sm:grid-cols-3">
        <Range {...range} set={setRange} />
      </Card>
      <p className="mb-4 text-sm text-muted">{t.insights.resultsIntro}</p>
      <ErrorText error={q.error} />
      {q.isPending ? (
        <Loading />
      ) : (
        q.data && (
          <div className="space-y-6">
            <section aria-labelledby="h-versions">
              <h2 id="h-versions" className="mb-2 font-semibold">{t.insights.versions}</h2>
              <Card>
                {q.data.versions.length === 0 ? (
                  <Empty>{t.insights.noData}</Empty>
                ) : (
                  <Table head={t.insights.versionsHead}>
                    {rank(q.data.versions).map((v) => (
                      <tr key={`${v.workflowId}@${v.version}`}>
                        <td>{v.workflowId} v{v.version}</td>
                        <td className="font-mono tabular-nums">{fmtInt(v.pieces)}</td>
                        <td className="font-mono tabular-nums">{fmtInt(v.leads)}</td>
                        <td className="font-mono tabular-nums">{fmtInt(v.clicks)}</td>
                        <td className="whitespace-nowrap font-mono tabular-nums">{fmtUsd(v.wonUsd)}</td>
                        <td className="whitespace-nowrap font-mono tabular-nums">{fmtUsd(v.costUsd)}</td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            </section>
            <section aria-labelledby="h-pieces">
              <h2 id="h-pieces" className="mb-2 font-semibold">{t.insights.pieces}</h2>
              <Card>
                {q.data.pieces.length === 0 ? (
                  <Empty>{t.insights.noPieces}</Empty>
                ) : (
                  <Table head={t.insights.piecesHead}>
                    {rank(q.data.pieces).map((p) => (
                      <tr key={p.artifactId}>
                        <td className="font-mono text-xs">{p.ref}</td>
                        <td>{p.network ? (t.network[p.network] ?? p.network) : '-'}</td>
                        <td>{p.workflowId} v{p.workflowVersion}</td>
                        <td className="font-mono tabular-nums">{fmtInt(p.leads)}</td>
                        <td className="font-mono tabular-nums">{fmtInt(p.clicks)}</td>
                        <td className="whitespace-nowrap font-mono tabular-nums">{fmtUsd(p.wonUsd)}</td>
                        <td className="whitespace-nowrap font-mono tabular-nums">{fmtUsd(p.costUsd)}</td>
                        <td><Link to={`/trabajos/${p.jobId}`} className="text-accent underline">{t.insights.job}<span className="sr-only">{t.insights.jobSr(p.ref)}</span></Link></td>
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
