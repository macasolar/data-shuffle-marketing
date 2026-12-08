import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { api } from '../api/client.ts'
import type { JobDetail as Detail, JobStep } from '../api/types.ts'
import ApprovalPanel from '../components/ApprovalPanel.tsx'
import { Output } from '../components/Outputs.tsx'
import { approvalTarget, outputKind } from '../logic.ts'
import { CANCELLABLE, fmtDate, fmtDuration, fmtInt, fmtUsd, RETRYABLE } from '../format.ts'
import { useT } from '../i18n.tsx'
import { useAction } from '../hooks.ts'
import { Button, Card, Empty, ErrorText, Loading, Page, Status, Table } from '../ui.tsx'

const ACTIVE = ['queued', 'running', 'waiting_budget']

const duration = (s: JobStep) => (s.startedAt && s.finishedAt ? Date.parse(s.finishedAt) - Date.parse(s.startedAt) : null)

function StepItem({ step, d }: { step: JobStep; d: Detail }) {
  const { t } = useT()
  const shown = outputKind(step.output) !== 'other'
  const awaiting = step.kind === 'approval' && step.status === 'awaiting_approval'
  const approvals = (d.approvals ?? []).filter((a) => a.jobStepId === step.id)
  return (
    <li className="relative border-l-2 border-line pb-6 pl-5 last:pb-0">
      <span aria-hidden className={`absolute -left-[7px] top-1.5 h-3 w-3 rounded-full ${step.status === 'succeeded' ? 'bg-emerald-400' : step.status === 'failed' ? 'bg-red-400' : awaiting ? 'bg-amber-300' : 'bg-line'}`} />
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">{t.stepKind[step.kind] ?? step.kind}</h3>
        <span className="font-mono text-xs text-muted">{step.stepId}</span>
        <Status value={step.status} label={t.stepStatus[step.status]} />
        {step.attempt > 1 && <span className="text-xs text-muted">{t.job.attempt(step.attempt)}</span>}
        <span className="text-xs text-muted">{fmtDuration(duration(step))}</span>
      </div>
      {step.error && <p className="mt-1 text-sm text-red-300">{step.error}</p>}
      {approvals.map((a) => (
        <p key={a.id} className="mt-1 text-sm">
          <Status value={a.decision} label={a.decision === 'approve' ? t.job.approved : t.job.rejected} /> {fmtDate(a.createdAt)}
          {a.edits != null && t.job.withEdits}
          {a.comment && `: ${a.comment}`}
        </p>
      ))}
      {awaiting && (
        <div className="mt-3">
          <ApprovalPanel jobId={d.job.id} step={step} target={approvalTarget(step, d.steps)} />
        </div>
      )}
      {step.output != null && !awaiting && (
        <details className="mt-2" open={shown}>
          <summary className="cursor-pointer text-sm text-muted">{t.job.result}</summary>
          <div className="mt-2">
            <Output output={step.output} artifacts={d.artifacts} />
          </div>
        </details>
      )}
    </li>
  )
}

export default function JobDetail() {
  const { id = '' } = useParams()
  const { t } = useT()
  const q = useQuery({
    queryKey: ['job', id],
    queryFn: () => api.job(id),
    refetchInterval: (query) => (ACTIVE.includes(query.state.data?.job.status ?? '') ? 5_000 : false),
  })
  const retry = useAction(() => api.retryJob(id))
  const cancel = useAction(() => api.cancelJob(id))
  if (q.isPending) return <Loading />
  if (q.isError) return <ErrorText error={q.error} />
  const d = q.data
  const { job } = d
  return (
    <Page
      title={t.job.title(job.workflowId, job.workflowVersion)}
      actions={
        <div className="flex gap-2">
          {RETRYABLE.includes(job.status) && (
            <Button onClick={() => retry.mutate(undefined)} disabled={retry.isPending}>
              {t.job.retry}
            </Button>
          )}
          {CANCELLABLE.includes(job.status) && (
            <Button variant="danger" onClick={() => cancel.mutate(undefined)} disabled={cancel.isPending}>
              {t.job.cancel}
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <ErrorText error={retry.error ?? cancel.error} />
        <Card>
          <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-muted">{t.job.status}</dt><dd><Status value={job.status} label={t.jobStatus[job.status]} /></dd></div>
            <div><dt className="text-muted">{t.job.cost}</dt><dd className="font-mono">{fmtUsd(job.totalCostUsd)}</dd></div>
            <div><dt className="text-muted">{t.job.created}</dt><dd>{fmtDate(job.createdAt)}</dd></div>
            <div><dt className="text-muted">{t.job.updated}</dt><dd>{fmtDate(job.updatedAt)}</dd></div>
          </dl>
          {job.error && <p className="mt-3 text-sm text-red-300">{job.error}</p>}
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-muted">{t.job.input}</summary>
            <dl className="mt-2 space-y-1">
              {Object.entries(job.input).map(([k, v]) => (
                <div key={k}>
                  <dt className="inline text-muted">{k}: </dt>
                  <dd className="inline whitespace-pre-wrap">{Array.isArray(v) ? v.join(', ') : String(v)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 font-mono text-xs text-muted">hash {job.workflowHash}</p>
          </details>
          <p className="mt-3 text-sm">
            <Link to={`/flujos/${job.workflowId}/v/${job.workflowVersion}`} className="text-accent underline">
              {t.job.seePrompts}
            </Link>
          </p>
        </Card>

        <section aria-labelledby="h-steps">
          <h2 id="h-steps" className="mb-3 text-lg font-semibold">{t.job.steps}</h2>
          <Card>
            {d.steps.length === 0 ? <Empty>{t.job.notStarted}</Empty> : <ol>{d.steps.map((s) => <StepItem key={s.id} step={s} d={d} />)}</ol>}
          </Card>
        </section>

        <section aria-labelledby="h-llm">
          <h2 id="h-llm" className="mb-3 text-lg font-semibold">{t.job.llmCalls}</h2>
          <Card>
            {d.llmCalls.length === 0 ? (
              <Empty>{t.job.noCalls}</Empty>
            ) : (
              <Table head={t.job.llmHead}>
                {d.llmCalls.map((c) => (
                  <tr key={c.id}>
                    <td className="font-mono text-xs">{c.stepId}</td>
                    <td className="whitespace-nowrap">{c.provider}/{c.model}</td>
                    <td className="font-mono text-xs">
                      {c.promptPath}
                      {(c.prompt || c.response) && (
                        <details>
                          <summary className="cursor-pointer text-muted">{t.job.seeText}</summary>
                          {c.prompt && <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-bg p-2">{c.prompt}</pre>}
                          {c.response && <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-bg p-2">{c.response}</pre>}
                        </details>
                      )}
                    </td>
                    <td className="font-mono tabular-nums">{fmtInt(c.tokensIn)}</td>
                    <td className="font-mono tabular-nums">{fmtInt(c.tokensOut)}</td>
                    <td className="whitespace-nowrap font-mono tabular-nums">{fmtUsd(c.costUsd)}</td>
                    <td className="whitespace-nowrap">{fmtDuration(c.latencyMs)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </section>
      </div>
    </Page>
  )
}
