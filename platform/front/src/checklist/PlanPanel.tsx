// The company's plan on its home page: what to do now, the AI's read of the business, the stages with
// every task linked, and the data still missing. Before a plan exists, the button that asks for one.
import { Link } from 'react-router'
import type { ChecklistStatus, Job } from '../api/types.ts'
import { fmtDate } from '../format.ts'
import { useT } from '../i18n.tsx'
import { ACTIVE } from '../logic.ts'
import { Button, ErrorText } from '../ui.tsx'
import { itemHref, ITEMS } from './data.ts'
import { Glyph } from './icons.tsx'
import { currentStage, type Plan, usePlanRequest } from './plan.ts'
import { effortOf, type fitGuide } from './profile.ts'

const panel = 'rounded-2xl border border-line bg-surface'
type Guide = ReturnType<typeof fitGuide>

const sectionOf = (id: string, guide: Guide) => guide.sections.find((s) => s.items.some((i) => i.id === id))

export function PlanPanel({ tenantId, guide, status, plan, job }: {
  tenantId: string
  guide: Guide
  status: (id: string) => ChecklistStatus
  plan: Plan | null
  /** The latest plan job, whatever its state. */
  job?: Job
}) {
  const { t, lang } = useT()
  const request = usePlanRequest(tenantId, guide, status)
  const working = request.isPending || (job && ACTIVE.includes(job.status))
  // A budget wait lasts until next month: say why instead of spinning.
  const waiting = job?.status === 'waiting_budget' ? <p className="text-sm text-amber-300">{job.error ?? t.jobStatus.waiting_budget}</p> : null
  const failed = job && !working && job.status !== 'succeeded' ? (job.error ?? t.jobStatus[job.status]) : null

  const ask = (
    <div className="space-y-2">
      <Button type="button" disabled={!!working} onClick={() => request.mutate(undefined)} variant={plan ? 'secondary' : 'primary'}>
        <span className="inline-flex items-center gap-2"><Glyph name="sparkle" className="h-4 w-4" />{plan ? t.presence.redoPlan : t.presence.createPlan}</span>
      </Button>
      <ErrorText error={request.error} />
    </div>
  )

  if (!plan) {
    return (
      <section className={`${panel} relative overflow-hidden border-accent/40 p-6 sm:p-8`} aria-labelledby="plan-title">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent/15 blur-3xl" aria-hidden />
        <div className="relative max-w-2xl space-y-3">
          <h2 id="plan-title" className="flex items-center gap-2 text-2xl font-semibold"><Glyph name="sparkle" className="h-6 w-6 text-accent" />{t.presence.planTitle}</h2>
          <p className="text-muted">{t.presence.createPlanHint}</p>
          {working ? (waiting ?? <Working />) : ask}
          {failed && <p className="text-sm text-red-300">{t.presence.planFailed(failed)}</p>}
        </div>
      </section>
    )
  }

  const now = currentStage(plan, status)
  const next = plan.stages[now]!.tasks.filter((x) => status(x.id) === 'pending').slice(0, 3)
  return (
    <section className="space-y-6" aria-labelledby="plan-title">
      {next.length > 0 && (
        <div className={`${panel} relative overflow-hidden border-accent/40 p-6 sm:p-8`}>
          <div className="pointer-events-none absolute -left-20 -top-24 h-64 w-64 rounded-full bg-accent/10 blur-3xl" aria-hidden />
          <h2 className="relative text-xs font-semibold uppercase tracking-widest text-accent">{t.presence.nowTitle}</h2>
          <ol className="relative mt-4 grid gap-3 md:grid-cols-3">
            {next.map((x, i) => {
              const e = effortOf(sectionOf(x.id, guide)?.id ?? '', x.id)
              return (
                <li key={x.id}>
                  <Link to={itemHref(x.id)} className="group flex h-full flex-col gap-2 rounded-xl border border-line bg-bg/60 p-4 transition hover:-translate-y-0.5 hover:border-accent/60">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-accent/15 font-display font-semibold text-accent">{i + 1}</span>
                    <span className="font-semibold leading-snug group-hover:text-accent">{ITEMS.get(x.id)?.title[lang]}</span>
                    {x.why && <span className="text-sm text-muted">{x.why}</span>}
                    <span className="mt-auto text-xs text-muted">{t.presence.who[e.who]} · {e.time[lang]} <span className="float-right text-accent">{t.presence.openTask} →</span></span>
                  </Link>
                </li>
              )
            })}
          </ol>
        </div>
      )}

      <div className={`${panel} grid gap-6 p-6 sm:p-8 lg:grid-cols-[2fr_1fr]`}>
        <div className="space-y-3">
          <h2 id="plan-title" className="flex items-center gap-2 text-2xl font-semibold"><Glyph name="sparkle" className="h-6 w-6 text-accent" />{t.presence.planTitle}</h2>
          <p className="leading-relaxed">{plan.summary}</p>
          {plan.priority && (
            <p className="rounded-lg border-l-2 border-accent bg-accent/5 px-4 py-3"><strong>{t.presence.priorityTitle}. </strong>{plan.priority}</p>
          )}
        </div>
        <div className="space-y-3 text-sm">
          {job && <p className="text-xs text-muted">{t.presence.planOf(fmtDate(job.createdAt))}</p>}
          {working ? (waiting ?? <Working />) : ask}
          {failed && <p className="text-red-300">{t.presence.planFailed(failed)}</p>}
        </div>
      </div>

      <ol className="grid gap-4 lg:grid-cols-2">
        {plan.stages.map((s, n) => {
          const done = s.tasks.filter((x) => status(x.id) === 'done').length
          const here = n === now && done < s.tasks.length
          return (
            <li key={n} className={`${panel} p-5 ${here ? 'border-accent/60 shadow-[0_8px_30px_-16px_var(--color-accent)]' : ''}`}>
              <div className="flex items-start gap-3">
                <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display font-semibold ${done === s.tasks.length ? 'bg-emerald-400/20 text-emerald-300' : here ? 'bg-accent text-bg' : 'bg-line text-muted'}`}>
                  {done === s.tasks.length ? <Glyph name="check" className="h-5 w-5" /> : n + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">{s.title || t.presence.addedByYou}</h3>
                  {s.goal && <p className="text-sm text-muted">{s.goal}</p>}
                </div>
                <span className="font-mono text-xs text-muted">{done}/{s.tasks.length}</span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
                <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.round((done / s.tasks.length) * 100)}%` }} />
              </div>
              <ul className="mt-4 space-y-2">
                {s.tasks.map((x) => {
                  const st = status(x.id)
                  return (
                    <li key={x.id} className="flex gap-2 text-sm">
                      <span className={`mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${st === 'done' ? 'border-emerald-400 bg-emerald-400/20' : 'border-line'}`} aria-label={st === 'done' ? t.presence.done : undefined}>
                        {st === 'done' && <Glyph name="check" className="h-3 w-3 text-emerald-300" />}
                      </span>
                      <span className="min-w-0">
                        <Link to={itemHref(x.id)} className={`hover:text-accent hover:underline ${st === 'done' ? 'text-muted line-through' : 'font-medium'}`}>{ITEMS.get(x.id)?.title[lang]}</Link>
                        {x.why && st !== 'done' && <span className="block text-xs text-muted">{x.why}</span>}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </li>
          )
        })}
      </ol>

      {plan.missing.length > 0 && (
        <div className={`${panel} p-5`}>
          <h3 className="font-semibold">{t.presence.missingTitle}</h3>
          <p className="mt-1 text-sm text-muted">{t.presence.missingHint} <a href="#business-context" className="text-accent underline">{t.presence.contextTitle}</a></p>
          <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            {plan.missing.map((m, i) => (
              <li key={i} className="rounded-lg border border-amber-400/25 bg-amber-400/5 px-3 py-2"><strong>{m.dato}</strong><span className="block text-xs text-muted">{m.motivo}</span></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function Working() {
  const { t } = useT()
  return (
    <p className="flex items-center gap-2 text-sm">
      <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden />
      {t.presence.planning}
    </p>
  )
}
