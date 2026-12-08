import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api/client.ts'
import type { Job, JobStatus } from '../api/types.ts'
import { fmtDate, fmtUsd } from '../format.ts'
import { useT } from '../i18n.tsx'
import { useCurrent } from '../hooks.ts'
import { Card, Empty, ErrorText, Loading, Page, Select, Status, Table } from '../ui.tsx'

export function JobsTable({ jobs, empty }: { jobs: Job[]; empty: string }) {
  const { t } = useT()
  if (jobs.length === 0) return <Empty>{empty}</Empty>
  return (
    <Table head={t.jobs.head}>
      {jobs.map((j) => (
        <tr key={j.id}>
          <td className="whitespace-nowrap">{fmtDate(j.createdAt)}</td>
          <td>
            {j.workflowId} <span className="text-muted">v{j.workflowVersion}</span>
          </td>
          <td>
            <Status value={j.status} label={t.jobStatus[j.status]} />
          </td>
          <td className="whitespace-nowrap font-mono tabular-nums">{fmtUsd(j.totalCostUsd)}</td>
          <td>
            <Link to={`/trabajos/${j.id}`} className="text-accent underline">
              {t.common.open}<span className="sr-only">{t.jobs.openSr(j.workflowId, fmtDate(j.createdAt))}</span>
            </Link>
          </td>
        </tr>
      ))}
    </Table>
  )
}

export default function Jobs() {
  const { tenantId } = useCurrent()
  const { t } = useT()
  const [params, setParams] = useSearchParams()
  const status = (params.get('status') ?? '') as JobStatus | ''
  const q = useQuery({ queryKey: ['jobs', tenantId, status], queryFn: () => api.jobs({ tenantId, status }), refetchInterval: 15_000 })
  return (
    <Page title={t.nav.jobs}>
      <Card>
        <div className="mb-4 max-w-xs">
          <Select label={t.jobs.status} value={status} onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})}>
            <option value="">{t.jobs.all}</option>
            {Object.entries(t.jobStatus).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <ErrorText error={q.error} />
        {q.isPending ? <Loading /> : <JobsTable jobs={q.data ?? []} empty={t.jobs.noMatch} />}
      </Card>
    </Page>
  )
}
