import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import { fmtUsd, todayPa } from '../format.ts'
import { useCurrent } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Card, ErrorText, Loading, Page, Stat } from '../ui.tsx'
import { JobsTable } from './Jobs.tsx'

export default function Home() {
  const { tenantId, tenantName, tenant } = useCurrent()
  const { t } = useT()
  const today = todayPa()
  const from = `${today.slice(0, 8)}01`
  const waiting = useQuery({ queryKey: ['jobs', tenantId, 'awaiting_approval'], queryFn: () => api.jobs({ tenantId, status: 'awaiting_approval' }) })
  const recent = useQuery({ queryKey: ['jobs', tenantId, ''], queryFn: () => api.jobs({ tenantId }) })
  const cost = useQuery({ queryKey: ['costs', tenantId, from, today, 'day'], queryFn: () => api.costs({ tenantId, from, to: today, groupBy: 'day' }) })

  return (
    <Page
      title={t.home.title(tenantName)}
      actions={
        <Link to="/nuevo" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-bg hover:brightness-110">
          {t.nav.newJob}
        </Link>
      }
    >
      <div className="space-y-6">
        {tenant && tenant.monthlyLimitUsd === null && (
          <p role="alert" className="rounded-md border border-amber-400/40 bg-amber-400/15 px-4 py-3 text-sm text-amber-300">
            {t.home.noLimit}
          </p>
        )}
        <section aria-labelledby="h-waiting">
          <h2 id="h-waiting" className="mb-2 font-semibold">
            {t.home.waiting}
          </h2>
          <Card>
            <ErrorText error={waiting.error} />
            {waiting.isPending ? <Loading /> : <JobsTable jobs={waiting.data ?? []} empty={t.home.nothingToApprove} />}
          </Card>
        </section>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label={t.home.monthCost} value={cost.data ? fmtUsd(cost.data.totalUsd) : '...'} sub={t.home.since(from)} />
          <Stat label={t.home.toApprove} value={waiting.data?.length ?? '...'} />
        </div>
        <ErrorText error={cost.error} />
        <section aria-labelledby="h-recent">
          <h2 id="h-recent" className="mb-2 font-semibold">
            {t.home.recent}
          </h2>
          <Card>
            <ErrorText error={recent.error} />
            {recent.isPending ? <Loading /> : <JobsTable jobs={(recent.data ?? []).slice(0, 10)} empty={t.home.noJobs} />}
          </Card>
        </section>
      </div>
    </Page>
  )
}
