import { useQuery } from '@tanstack/react-query'
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import ID_MAP from '../checklist/id-map.json'
import { Link, Navigate, useLocation, useParams } from 'react-router'
import { api, ApiError } from '../api/client.ts'
import type { ChecklistFile, ChecklistProgress, ChecklistStatus, Job, PresenceFieldsOutput, PresencePlanOutput, ScanCheck } from '../api/types.ts'
import { devBrief, type Effort, effectiveStatus, effortOf, fitGuide, LANGUAGE_NAME, NETWORK_LABEL, otherLanguages, type Network, profileSeen, profileText, PROFILE_ITEM, QUESTIONS, scanOf, startHere, type Verdict, WHY } from '../checklist/profile.ts'
import { byItem, draftInput, isFile, itemHref, ITEMS, type Item, type Priority, savedData, type Section, tally } from '../checklist/data.ts'
import { FileField, FileThumb } from '../checklist/FileField.tsx'
import { DomainCheck } from '../checklist/DomainCheck.tsx'
import { SlotSpec } from '../checklist/SlotSpec.tsx'
import { KIT_ITEM, KIT_SLOTS, kitProgress, parseColors } from '../checklist/kit.ts'
import { Glyph, GroupIcon, Ring, SectionIcon } from '../checklist/icons.tsx'
import { PlanPanel } from '../checklist/PlanPanel.tsx'
import { businessTypeOf, starterPack } from '../checklist/packs.ts'
import { addedOf, currentStage, type Plan, PLAN_WORKFLOW, readPlan } from '../checklist/plan.ts'
import { sectionPrompt, taskPrompt, type PromptCtx } from '../checklist/prompts.ts'
import { FieldDrafts } from '../components/Outputs.tsx'
import { fmtDate } from '../format.ts'
import { useAction, useCurrent } from '../hooks.ts'
import { type Lang, useT } from '../i18n.tsx'
import { ACTIVE, GROUP_COLOR, KIT_COLOR, PRESENCE_GROUPS } from '../logic.ts'
import { Button, ErrorText, Loading, Page, PickTenant } from '../ui.tsx'

type Filter = 'all' | 'essential' | 'open' | 'stage'
type Guide = ReturnType<typeof fitGuide>
type TaskOutput = { resumen: string; pasos: string[]; textos: { titulo: string; texto: string }[]; faltan: string[] }

const DRAFT_WORKFLOW = 'presence-fields'
const TASK_WORKFLOW = 'presence-task'
const MAX_CONTEXT = 30_000 // same limit as the API

const PRIORITY_TONE: Record<Priority, string> = {
  essential: 'bg-accent/15 text-orange-200 ring-accent/30',
  recommended: 'bg-sky-500/10 text-sky-200 ring-sky-400/25',
  optional: 'bg-line/60 text-muted ring-line',
}

const panel = 'rounded-2xl border border-line bg-surface'
const field = 'w-full rounded-lg border border-line bg-bg px-3 py-2 placeholder:text-muted/60 focus:border-[var(--g)]'

/** The group colour as a CSS variable, so everything below can tint with it. */
const tint = (color: string) => ({ '--g': color }) as CSSProperties

function Bar({ done, total, label, color = 'var(--color-accent)' }: { done: number; total: number; label: string; color?: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-line" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
    </div>
  )
}

/** The big free-text box the AI drafts from. Stored in the tenant's settings, so every workflow reads it. */
function BusinessContext({ tenantId, saved }: { tenantId: string; saved: string }) {
  const { t } = useT()
  const [text, setText] = useState(saved)
  const save = useAction((context: string) => api.setChecklistContext(tenantId, context))
  const pct = Math.min(100, Math.round((text.length / MAX_CONTEXT) * 100))
  return (
    <section className={`${panel} overflow-hidden`} aria-labelledby="context-title" style={tint('#e8503a')}>
      <div className="flex items-start gap-4 border-b border-line bg-gradient-to-r from-accent/10 to-transparent p-5">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent ring-1 ring-inset ring-accent/30">
          <Glyph name="sparkle" className="h-6 w-6" />
        </span>
        <div>
          <h2 id="context-title" className="text-lg font-semibold">{t.presence.contextTitle}</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted">{t.presence.contextIntro}</p>
        </div>
      </div>
      <form
        className="space-y-3 p-5"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate(text)
        }}
      >
        <label className="sr-only" htmlFor="business-context">{t.presence.contextTitle}</label>
        <textarea
          id="business-context"
          className={`${field} min-h-80 px-4 py-3 font-mono text-sm leading-relaxed`}
          rows={18}
          maxLength={MAX_CONTEXT}
          value={text}
          placeholder={t.presence.contextPlaceholder}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={save.isPending || text.trim() === saved}>{t.common.save}</Button>
          {!text.trim() && (
            <Button type="button" variant="secondary" onClick={() => setText(t.presence.contextTemplate)}>{t.presence.useTemplate}</Button>
          )}
          {save.isSuccess && text.trim() === saved && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-300"><Glyph name="check" className="h-4 w-4" />{t.presence.contextSaved}</span>
          )}
          <span className="ml-auto flex items-center gap-2 font-mono text-xs text-muted">
            <span className="h-1 w-24 overflow-hidden rounded-full bg-line" aria-hidden><span className="block h-full bg-accent/70" style={{ width: `${pct}%` }} /></span>
            {t.presence.contextChars(text.length, MAX_CONTEXT)}
          </span>
        </div>
        <ErrorText error={save.error} />
      </form>
    </section>
  )
}

/** The latest AI draft for one task: polls while the job runs, then shows the texts ready to copy or use. */
function Draft({ job, onUse, labels }: { job: Job; onUse: (fieldId: string, text: string) => void; labels: Map<string, string> }) {
  const { t } = useT()
  const q = useQuery({
    queryKey: ['job', job.id],
    queryFn: () => api.job(job.id),
    refetchInterval: (query) => (ACTIVE.includes(query.state.data?.job.status ?? job.status) ? 3_000 : false),
  })
  const current = q.data?.job ?? job
  const output = q.data?.steps.find((s) => s.stepId === 'write')?.output as PresenceFieldsOutput | undefined
  return (
    <div className="space-y-3 rounded-xl border border-accent/25 bg-accent/5 p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <Glyph name="sparkle" className="h-4 w-4 text-accent" />
        <span>{t.presence.draftOf(fmtDate(current.createdAt))}</span>
        <Link className="text-accent underline" to={`/trabajos/${current.id}`}>{t.presence.viewJob}</Link>
      </div>
      {ACTIVE.includes(current.status) ? (
        <p className="flex items-center gap-2 text-sm">
          <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden />
          {current.status === 'waiting_budget' ? (current.error ?? t.jobStatus.waiting_budget) : t.presence.drafting}
        </p>
      ) : output ? (
        <FieldDrafts output={output} onUse={onUse} labels={labels} />
      ) : (
        <p className="text-sm text-red-300">{current.error ?? t.jobStatus[current.status]}</p>
      )}
      {output && current.error && <p className="text-xs text-red-300">{current.error}</p>}
      <ErrorText error={q.error} />
    </div>
  )
}

const sameValues = (a: Record<string, string>, b: Record<string, string>) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...keys].every((k) => (a[k] ?? '').trim() === (b[k] ?? '').trim())
}

const Heading = ({ children }: { children: ReactNode }) => (
  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{children}</h4>
)

/** One step, larger, with its detailed how-to; moves between steps without closing. */
function StepDialog({ item, index, onIndex, onClose }: { item: Item; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const { t, lang } = useT()
  const closeRef = useRef<HTMLButtonElement>(null)
  const steps = item.steps[lang]
  const detail = item.stepDetails?.[lang][index]
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' && index < steps.length - 1) onIndex(index + 1)
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, steps.length, onIndex, onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="step-title"
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-line px-5 py-3">
          <span className="font-mono text-xs text-[var(--g)]">{t.presence.stepOf(index + 1, steps.length)}</span>
          <span className="flex-1 truncate text-xs text-muted">{item.title[lang]}</span>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t.presence.close} className="rounded-md px-2 text-xl leading-none text-muted hover:bg-line hover:text-ink">×</button>
        </div>
        <div className="max-h-[65vh] space-y-4 overflow-y-auto px-5 py-5">
          <div className="flex gap-3">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--g)]/15 font-display font-semibold text-[var(--g)]">{index + 1}</span>
            <h3 id="step-title" className="text-lg font-semibold leading-snug">{steps[index]}</h3>
          </div>
          {detail && <p className="whitespace-pre-line leading-relaxed text-ink/90">{detail}</p>}
          {index === 0 && item.doAt?.length ? (
            <div className="flex flex-wrap gap-2">
              {item.doAt.map((d) => (
                <a key={d.url} href={d.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-[var(--g)]/15 px-3 py-1.5 text-sm font-medium text-ink hover:bg-[var(--g)]/25">
                  {d.label} <span aria-hidden>↗</span>
                </a>
              ))}
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-2 border-t border-line px-5 py-3">
          <div className="flex gap-1" aria-hidden>
            {steps.map((_, i) => <span key={i} className={`h-1.5 w-1.5 rounded-full ${i === index ? 'bg-[var(--g)]' : 'bg-line'}`} />)}
          </div>
          <span className="ml-auto flex gap-2">
            <Button type="button" variant="secondary" disabled={index === 0} onClick={() => onIndex(index - 1)}>← {t.presence.prevStep}</Button>
            {index < steps.length - 1 ? (
              <Button type="button" onClick={() => onIndex(index + 1)}>{t.presence.nextStep} →</Button>
            ) : (
              <Button type="button" onClick={onClose}>{t.presence.close}</Button>
            )}
          </span>
        </div>
      </div>
    </div>
  )
}

const TaskLink = ({ id }: { id: string }) => {
  const { lang } = useT()
  return (
    <Link className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink hover:border-[var(--g)]" to={itemHref(id)}>
      {ITEMS.get(id)?.title[lang] ?? id}
    </Link>
  )
}

/** A task field that lives in the brand kit: files upload straight into the kit, text shows what the kit says. */
function KitRef({ slots, kitValues, kitFiles, tenantId }: { slots: string[]; kitValues: Record<string, string>; kitFiles: ChecklistFile[]; tenantId: string }) {
  const { t, lang } = useT()
  return (
    <div className="space-y-3 rounded-lg border border-[#f472b6]/25 bg-[#f472b6]/5 p-3">
      <p className="flex items-center gap-2 text-xs text-muted">
        <Glyph name="palette" className="h-4 w-4 text-[#f472b6]" />
        {t.presence.kitFrom}
        <Link to={`/presencia/kit#kit-${slots[0]}`} className="ml-auto text-[#f472b6] underline">{t.presence.kitEdit}</Link>
      </p>
      {slots.map((id) => {
        const slot = KIT_SLOTS.get(id)
        if (!slot) return null
        const label = slot.label[lang]
        const value = kitValues[id]?.trim() ?? ''
        return (
          <div key={id}>
            {slots.length > 1 && <span className="mb-1 block text-xs font-medium">{label}</span>}
            <div className="mb-2"><SlotSpec id={id} /></div>
            {slot.kind === 'file' ? (
              <FileField field={{ id, name: id, aliases: [], label: slot.label, type: 'file', accept: slot.accept, multiple: slot.multiple, public: slot.public }} files={kitFiles.filter((f) => f.fieldId === id)} tenantId={tenantId} itemId={KIT_ITEM} label={label} />
            ) : slot.kind === 'colors' ? (
              parseColors(value).length ? (
                <div className="flex flex-wrap gap-2">
                  {parseColors(value).map((c, i) => (
                    <span key={i} className="inline-flex items-center gap-2 rounded-full border border-line py-0.5 pl-0.5 pr-2 text-xs">
                      <span className="h-5 w-5 rounded-full" style={{ background: c.hex }} />
                      {c.name || c.role} <span className="font-mono text-muted">{c.hex}</span>
                    </span>
                  ))}
                </div>
              ) : <p className="text-xs text-muted">{t.presence.kitEmpty}</p>
            ) : value ? (
              <p className="whitespace-pre-line text-sm">{value}</p>
            ) : (
              <p className="text-xs text-muted">{t.presence.kitEmpty}</p>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Copies a text and flips its label to "Copiado" for a moment. */
function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  return (
    <Button type="button" variant="secondary" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}>
      {copied ? t.presence.copied : (label ?? t.presence.copy)}
    </Button>
  )
}

/** The result of "Hazlo con IA" for a task with no text fields: summary, steps, ready texts and what is missing. */
function TaskResult({ job }: { job: Job }) {
  const { t } = useT()
  const q = useQuery({
    queryKey: ['job', job.id],
    queryFn: () => api.job(job.id),
    refetchInterval: (query) => (ACTIVE.includes(query.state.data?.job.status ?? job.status) ? 3_000 : false),
  })
  const current = q.data?.job ?? job
  const out = q.data?.steps.find((x) => x.stepId === 'write')?.output as TaskOutput | undefined
  return (
    <div className="space-y-3 rounded-xl border border-accent/25 bg-accent/5 p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <Glyph name="sparkle" className="h-4 w-4 text-accent" />
        <span>{t.presence.draftOf(fmtDate(current.createdAt))}</span>
        <Link className="text-accent underline" to={`/trabajos/${current.id}`}>{t.presence.viewJob}</Link>
      </div>
      {ACTIVE.includes(current.status) ? (
        <p className="flex items-center gap-2 text-sm">
          <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden />
          {current.status === 'waiting_budget' ? (current.error ?? t.jobStatus.waiting_budget) : t.presence.aiDoing}
        </p>
      ) : out ? (
        <div className="space-y-3 text-sm">
          <p>{out.resumen}</p>
          {out.pasos?.length > 0 && (
            <div>
              <Heading>{t.presence.taskSteps}</Heading>
              <ol className="list-decimal space-y-1 pl-5">{out.pasos.map((p, i) => <li key={i}>{p}</li>)}</ol>
            </div>
          )}
          {out.textos?.length > 0 && (
            <div className="space-y-2">
              <Heading>{t.presence.taskTexts}</Heading>
              {out.textos.map((x, i) => (
                <div key={i} className="rounded-lg border border-line bg-bg/50 p-3">
                  <p className="font-medium">{x.titulo}</p>
                  <p className="my-1 whitespace-pre-wrap">{x.texto}</p>
                  <CopyButton text={x.texto} />
                </div>
              ))}
            </div>
          )}
          {out.faltan?.length > 0 && (
            <div>
              <Heading>{t.presence.taskMissing}</Heading>
              <ul className="list-disc space-y-1 pl-5">{out.faltan.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-red-300">{current.error ?? t.jobStatus[current.status]}</p>
      )}
      <ErrorText error={q.error} />
    </div>
  )
}

/** Who usually does a task and how long it takes, plus the brief for a developer. The AI button goes in `children`. */
function Handoff({ item, effort, children }: { item: Item; effort: Effort; children?: ReactNode }) {
  const { t, lang } = useT()
  const { tenantName } = useCurrent()
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="inline-flex items-center gap-1 rounded-full bg-line/60 px-2.5 py-1 text-muted" title={t.presence.whoTitle}>
        {t.presence.who[effort.who]} · {effort.time[lang]}
      </span>
      {effort.who === 'dev' && (
        <Button
          type="button"
          variant="secondary"
          onClick={() => navigator.clipboard.writeText(devBrief(item, lang, tenantName)).then(() => setCopied(true))}
        >
          {copied ? t.presence.copied : t.presence.sendToDev}
        </Button>
      )}
      {children}
    </div>
  )
}

function ItemRow({ section, item, row, files, kitValues, languages, kitFiles, tenantId, open, lastDraft, lastTask, hasAi, prompt, hasContext, others, verdict, scan, planWhy, onAddToPlan }: {
  section: Section
  item: Item
  verdict?: Verdict
  scan?: ScanCheck
  /** Why the plan includes this task (empty for one added by hand). */
  planWhy?: string
  /** Set for a task outside the plan, shown because "show all" is on. */
  onAddToPlan?: () => void
  row?: ChecklistProgress
  files: ChecklistFile[]
  kitValues: Record<string, string>
  /** The business's other languages: copy fields get one more box per language, saved as `<id>@<lang>`. */
  languages: string[]
  kitFiles: ChecklistFile[]
  tenantId: string
  open: boolean
  lastDraft?: Job
  /** The latest presence-task job of this task. */
  lastTask?: Job
  hasAi: boolean
  /** The pre-compiled prompt; a function so it is built only when shown. */
  prompt: () => string
  hasContext: boolean
  /** What the other tasks saved, for the draft prompt. A function so it is built only on click. */
  others: () => string
}) {
  const { t, lang } = useT()
  const status = row?.status ?? 'pending'
  const [note, setNote] = useState(row?.note ?? '')
  const [values, setValues] = useState<Record<string, string>>(row?.values ?? {})
  const [used, setUsed] = useState(false)
  const [step, setStep] = useState<number | null>(null)
  const save = useAction((body: { status?: ChecklistStatus; note?: string | null; values?: Record<string, string>; ai?: boolean }) =>
    api.setChecklist(item.id, { tenantId, ...body }),
  )
  const draft = useAction(() => api.createJob({ tenantId, workflowId: DRAFT_WORKFLOW, input: draftInput(section, item, note, values, others()) }))
  const task = useAction(() => api.createJob({ tenantId, workflowId: TASK_WORKFLOW, input: draftInput(section, item, note, values, others()) }))
  const [showPrompt, setShowPrompt] = useState(false)
  const labels = new Map(item.fields.map((f) => [f.id, f.label[lang]]))
  const use = (fieldId: string, text: string) => {
    setValues((v) => ({ ...v, [fieldId]: text }))
    setUsed(true)
  }
  const dirty = note !== (row?.note ?? '') || !sameValues(values, row?.values ?? {})
  const filesOf = (fieldId: string) => files.filter((f) => f.fieldId === fieldId)
  const kitFilled = (slots: string[]) => slots.some((id) => kitFiles.some((f) => f.fieldId === id) || !!kitValues[id]?.trim())
  const filled = item.fields.filter((f) => (f.kit ? kitFilled(f.kit) : isFile(f) ? filesOf(f.id).length > 0 : row?.values?.[f.id])).length
  const canDraft = item.fields.some((f) => !isFile(f) && !f.kit)
  const title = item.title[lang]
  const done = status === 'done'
  const drafting = draft.isPending || (lastDraft && ACTIVE.includes(lastDraft.status))
  const aiBusy = canDraft ? !!drafting : task.isPending || !!(lastTask && ACTIVE.includes(lastTask.status))
  const refused = [draft.error, task.error].some((e) => e instanceof ApiError && e.code === 'plan_limit')
  const promptMode = !hasAi || refused
  const doWithAi = () => (promptMode ? setShowPrompt((v) => !v) : canDraft ? draft.mutate(undefined) : task.mutate(undefined))
  return (
    <li
      id={item.id}
      className={`scroll-mt-24 overflow-hidden rounded-xl border bg-bg/40 transition-colors ${done ? 'border-[var(--g)]/30' : 'border-line hover:border-muted/40'} ${status === 'na' ? 'opacity-55' : ''}`}
    >
      <details open={open} className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <label className="relative inline-flex shrink-0" onClick={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              className="peer h-6 w-6 cursor-pointer appearance-none rounded-full border-2 border-line transition-colors checked:border-[var(--g)] checked:bg-[var(--g)] hover:border-[var(--g)] disabled:cursor-not-allowed"
              checked={done}
              disabled={save.isPending || status === 'na'}
              aria-label={t.presence.markDone(title)}
              onChange={(e) => save.mutate({ status: e.target.checked ? 'done' : 'pending' })}
            />
            <Glyph name="check" className="pointer-events-none absolute inset-1 h-4 w-4 text-bg opacity-0 peer-checked:opacity-100" />
          </label>
          <span className={`flex-1 ${done ? 'text-muted line-through decoration-muted/50' : 'font-medium'}`}>{title}</span>
          {item.fields.length > 0 && filled > 0 && (
            <span className="hidden font-mono text-xs text-muted sm:inline" title={t.presence.dataTitle}>{filled}/{item.fields.length}</span>
          )}
          {lastDraft && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-xs text-orange-200">
              <Glyph name="sparkle" className="h-3 w-3" />{t.presence.hasDraft}
            </span>
          )}
          {scan && (
            <span title={scan.detail} className={`hidden rounded-full px-2 py-0.5 text-xs sm:inline ${scan.ok ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-300'}`}>
              {scan.ok ? t.presence.scanOk : t.presence.scanBad}
            </span>
          )}
          {onAddToPlan && <span className="hidden rounded-full border border-dashed border-line px-2 py-0.5 text-xs text-muted sm:inline">{t.presence.offPlan}</span>}
          {verdict && <span className="hidden font-mono text-xs text-muted md:inline">{t.presence.stage(verdict.stage)}</span>}
          {status === 'na' && <span className="rounded-full bg-line px-2 py-0.5 text-xs text-muted">{t.presence.na}</span>}
          <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ring-1 ring-inset ${PRIORITY_TONE[item.priority]}`}>{t.presence.priority[item.priority]}</span>
          <span className="text-lg leading-none text-muted transition-transform group-open:rotate-90" aria-hidden>›</span>
        </summary>

        <div className="space-y-6 border-t border-line px-4 py-5 text-sm leading-relaxed sm:px-6">
          {item.description && <p className="text-base leading-relaxed">{item.description[lang]}</p>}
          {scan && <p className={`text-sm ${scan.ok ? 'text-emerald-300' : 'text-amber-300'}`}>{scan.ok ? t.presence.scanOk : t.presence.scanBad}: {scan.detail}</p>}
          {planWhy && <p className="rounded-lg border-l-2 border-accent bg-accent/5 px-4 py-2 text-sm"><strong>{t.presence.planWhy}. </strong>{planWhy}</p>}
          {onAddToPlan && <Button type="button" variant="secondary" onClick={onAddToPlan}>+ {t.presence.addToPlan}</Button>}
          {verdict?.level === 'lower' && verdict.why && <p className="text-xs text-muted">{t.presence.lowered(WHY[verdict.why][lang])}</p>}
          <Handoff item={item} effort={effortOf(section.id, item.id)}>
            <Button type="button" disabled={aiBusy} onClick={doWithAi}>
              <span className="inline-flex items-center gap-2"><Glyph name="sparkle" className="h-4 w-4" />{aiBusy ? t.presence.aiDoing : t.presence.aiDo}</span>
            </Button>
          </Handoff>
          {promptMode && (showPrompt || refused) && (
            <div className="space-y-2 rounded-xl border border-line p-4">
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs text-muted">{prompt()}</pre>
              <div className="flex flex-wrap items-center gap-3">
                <CopyButton text={prompt()} label={t.presence.copyPrompt} />
                <span className="text-xs text-muted">{t.presence.promptPaste}</span>
                <Link to="/presencia/cuenta" className="text-xs text-accent underline">{t.presence.promptUpgrade}</Link>
              </div>
            </div>
          )}
          {hasAi && !canDraft && <ErrorText error={task.error} />}
          {hasAi && !canDraft && lastTask && <TaskResult job={lastTask} />}
          {item.doAt?.length ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">{t.presence.doAt}</span>
              {item.doAt.map((d) => (
                <a key={d.url} href={d.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-[var(--g)]/15 px-3 py-1.5 font-medium text-ink ring-1 ring-inset ring-[var(--g)]/30 hover:bg-[var(--g)]/25">
                  {d.label} <span aria-hidden>↗</span>
                </a>
              ))}
            </div>
          ) : null}
          <p className="rounded-lg border-l-2 border-[var(--g)] bg-[var(--g)]/5 px-4 py-3">
            <strong>{t.presence.why}. </strong>{item.why[lang]}
          </p>
          {item.dependsOn?.length ? (
            <p className="flex flex-wrap items-center gap-2 text-muted">
              <span>{t.presence.dependsOn}:</span>
              {item.dependsOn.map((d) => <TaskLink key={d} id={d} />)}
            </p>
          ) : null}
          {item.related?.length ? (
            <p className="flex flex-wrap items-center gap-2 text-muted">
              <span>{t.presence.related}:</span>
              {item.related.map((d) => <TaskLink key={d} id={d} />)}
            </p>
          ) : null}

          <div>
            <Heading>{t.presence.steps}</Heading>
            {item.stepDetails && <p className="-mt-1 mb-2 text-xs text-muted">{t.presence.stepHint}</p>}
            <ol className="space-y-1">
              {item.steps[lang].map((s, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => setStep(i)}
                    className="group/step flex w-full gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--g)]/10"
                  >
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--g)]/15 font-mono text-[11px] text-[var(--g)]">{i + 1}</span>
                    <span className="flex-1">{s}</span>
                    <span className="text-muted opacity-0 transition-opacity group-hover/step:opacity-100" aria-hidden>›</span>
                  </button>
                </li>
              ))}
            </ol>
            {step !== null && <StepDialog item={item} index={step} onIndex={setStep} onClose={() => setStep(null)} />}
          </div>

          {item.links.length > 0 && (
            <div>
              <Heading>{t.presence.links}</Heading>
              <ul className="flex flex-wrap gap-2">
                {item.links.map((l) => (
                  <li key={l.url}>
                    <a className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1 text-xs hover:border-[var(--g)] hover:text-ink" href={l.url} target="_blank" rel="noreferrer">
                      {l.label} <span aria-hidden>↗</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {canDraft && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" disabled={!!drafting} onClick={() => draft.mutate(undefined)}>
                  <span className="inline-flex items-center gap-2">
                    <Glyph name="sparkle" className="h-4 w-4" />
                    {drafting ? t.presence.drafting : lastDraft ? t.presence.redraft : t.presence.draft}
                  </span>
                </Button>
                <span className="text-xs text-muted">{hasContext ? t.presence.draftHint : t.presence.draftNoContext}</span>
              </div>
              <ErrorText error={draft.error} />
              {lastDraft && <Draft job={lastDraft} onUse={use} labels={labels} />}
            </div>
          )}

          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              save.mutate({ note, values, ...(used ? { ai: true } : {}) }, { onSuccess: () => setUsed(false) })
            }}
          >
            {item.fields.length > 0 && (
              <fieldset className="rounded-xl border border-line p-4">
                <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-muted">{t.presence.dataTitle}</legend>
                <p className="mb-4 text-xs text-muted">{t.presence.dataHint}</p>
                <div className="grid gap-4 lg:grid-cols-2">
                  {item.fields.map((f) => {
                    if (f.kit) {
                      return (
                        <div key={f.id} className="lg:col-span-2">
                          <span className="flex items-center gap-2 font-medium">
                            {f.label[lang]}
                            {kitFilled(f.kit) && <Glyph name="check" className="h-3.5 w-3.5 text-[var(--g)]" />}
                          </span>
                          {f.hint && <span className="mt-0.5 block text-xs text-muted">{f.hint[lang]}</span>}
                          <div className="mt-1.5"><KitRef slots={f.kit} kitValues={kitValues} kitFiles={kitFiles} tenantId={tenantId} /></div>
                        </div>
                      )
                    }
                    if (isFile(f)) {
                      return (
                        <div key={f.id} className="lg:col-span-2">
                          <span className="flex items-center gap-2 font-medium">
                            {f.label[lang]}
                            {filesOf(f.id).length > 0 && <Glyph name="check" className="h-3.5 w-3.5 text-[var(--g)]" />}
                          </span>
                          {f.hint && <span className="mt-0.5 block text-xs text-muted">{f.hint[lang]}</span>}
                          <div className="mt-1.5">
                            <FileField field={f} files={filesOf(f.id)} tenantId={tenantId} itemId={item.id} label={f.label[lang]} />
                          </div>
                        </div>
                      )
                    }
                    const long = (values[f.id] ?? '').length > 120
                    return (
                      <div key={f.id} className={long || f.id === 'domain-options' || f.id === 'main-domain' ? 'lg:col-span-2' : ''}>
                      <label className="block">
                        <span className="flex items-center gap-2 font-medium">
                          {f.label[lang]}
                          {row?.values?.[f.id] && <Glyph name="check" className="h-3.5 w-3.5 text-[var(--g)]" />}
                        </span>
                        {f.hint && <span className="mt-0.5 block text-xs text-muted">{f.hint[lang]}</span>}
                        <textarea
                          className={`${field} mt-1.5`}
                          rows={long ? 5 : 2}
                          maxLength={4000}
                          value={values[f.id] ?? ''}
                          onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
                        />
                      </label>
                      {f.copy && languages.map((l) => (
                        <label key={l} className="mt-2 block">
                          <span className="text-xs text-muted">{f.label[lang]} ({LANGUAGE_NAME[l]?.[lang] ?? l})</span>
                          <textarea
                            className={`${field} mt-1`}
                            rows={long ? 5 : 2}
                            maxLength={4000}
                            value={values[`${f.id}@${l}`] ?? ''}
                            onChange={(e) => setValues((v) => ({ ...v, [`${f.id}@${l}`]: e.target.value }))}
                          />
                        </label>
                      ))}
                      {(f.id === 'domain-options' || f.id === 'main-domain') && <DomainCheck />}
                      </div>
                    )
                  })}
                </div>
                {used && dirty && <p className="mt-3 text-xs text-accent">{t.presence.usedHint}</p>}
              </fieldset>
            )}
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{t.presence.note}</span>
              <textarea className={field} rows={3} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={save.isPending || !dirty}>{t.presence.saveAll}</Button>
              {dirty && <span className="inline-flex items-center gap-1 text-xs text-amber-300"><span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden />{t.presence.unsaved}</span>}
              <Button type="button" variant="secondary" disabled={save.isPending} onClick={() => save.mutate({ status: status === 'na' ? 'pending' : 'na' })}>
                {status === 'na' ? t.presence.undoNa : t.presence.na}
              </Button>
              {row?.updatedBy && <span className="ml-auto text-xs text-muted">{t.presence.lastBy(row.updatedBy, fmtDate(row.updatedAt))}</span>}
            </div>
            <ErrorText error={save.error} />
          </form>
        </div>
      </details>
    </li>
  )
}

/** Downloads the client's record: the context plus every saved value, grouped by task, with readable names. */
function downloadData(progress: ChecklistProgress[], files: ChecklistFile[], context: string, lang: Lang) {
  const tasks = progress.flatMap((r) => {
    const item = ITEMS.get(r.itemId)
    if (!item || !Object.keys(r.values ?? {}).length) return []
    const fields = Object.entries(r.values).map(([id, value]) => ({ id, label: item.fields.find((f) => f.id === id)?.label[lang] ?? id, value }))
    return [{ id: r.itemId, task: item.title[lang], status: r.status, fields }]
  })
  // The list of uploaded files (name, id, where); the bytes stay on the server.
  const fileList = files.map((f) => ({ id: f.id, task: f.itemId, field: f.fieldId, name: f.name, mime: f.mime, size: f.size, uploadedAt: f.createdAt }))
  const kit = progress.find((r) => r.itemId === KIT_ITEM)?.values ?? {}
  const blob = new Blob([JSON.stringify({ context, brandKit: kit, tasks, files: fileList }, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'presencia-digital.json'
  a.click()
  URL.revokeObjectURL(a.href)
}

/** The brand kit at a glance on the overview: logo, palette and how complete it is. */
function KitCard({ progress, files }: { progress: ChecklistProgress[]; files: ChecklistFile[] }) {
  const { t } = useT()
  const row = progress.find((r) => r.itemId === KIT_ITEM)
  const kitFiles = files.filter((f) => f.itemId === KIT_ITEM)
  const p = kitProgress(row, new Set(kitFiles.map((f) => f.fieldId)))
  const logo = kitFiles.find((f) => f.fieldId === 'logo-primary') ?? kitFiles.find((f) => f.fieldId === 'logo-symbol')
  const colors = parseColors(row?.values.colors)
  return (
    <Link
      to="/presencia/kit"
      style={tint(KIT_COLOR)}
      className={`${panel} group flex flex-wrap items-center gap-5 p-5 transition hover:-translate-y-0.5 hover:border-[var(--g)]/60 hover:shadow-[0_8px_30px_-12px_var(--g)]`}
    >
      {logo ? (
        <FileThumb file={logo} className="h-16 w-16" />
      ) : (
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--g)]/15 text-[var(--g)] ring-1 ring-inset ring-[var(--g)]/30">
          <Glyph name="palette" className="h-8 w-8" />
        </span>
      )}
      <div className="min-w-56 flex-1">
        <h2 className="text-lg font-semibold">{t.nav.presenceKit}</h2>
        <p className="mt-1 text-sm text-muted">{t.presence.kitFilled(p.done, p.total)}</p>
        {colors.length > 0 && (
          <div className="mt-2 flex gap-1">
            {colors.map((c, i) => <span key={i} className="h-5 w-8 rounded" style={{ background: c.hex }} title={`${c.name} ${c.hex}`} />)}
          </div>
        )}
      </div>
      <Ring done={p.done} total={p.total} color={KIT_COLOR} label={t.nav.presenceKit} size={64} />
      <span className="text-sm text-[var(--g)] group-hover:underline">{t.presence.kitOpen} →</span>
    </Link>
  )
}

const Stat = ({ value, label }: { value: ReactNode; label: string }) => (
  <div className="rounded-xl border border-line bg-bg/50 px-4 py-3">
    <div className="font-display text-2xl font-semibold">{value}</div>
    <div className="text-xs text-muted">{label}</div>
  </div>
)

/** The business profile at a glance, what the website check found and the first tasks to do. */
function ProfileCard({ guide, values, status, hasPlan }: { guide: Guide; values: Record<string, string>; status: (id: string) => ChecklistStatus; hasPlan: boolean }) {
  const { t, lang } = useT()
  const a = guide.answers
  const chips = QUESTIONS.flatMap((q) => {
    const o = q.options.find((x) => x.value === a[q.key])
    return o ? [o.label[lang]] : []
  })
  const nets = (a.networks ?? '').split(',').flatMap((n) => (NETWORK_LABEL[n as Network] ? [NETWORK_LABEL[n as Network]] : []))
  if (!chips.length && !nets.length) {
    return (
      <Link to="/presencia/perfil" className={`${panel} flex flex-wrap items-center gap-4 border-accent/40 p-5 hover:border-accent`}>
        <Glyph name="sparkle" className="h-8 w-8 text-accent" />
        <div className="min-w-56 flex-1">
          <h2 className="text-lg font-semibold">{t.presence.setupProfile}</h2>
          <p className="mt-1 text-sm text-muted">{t.presence.setupProfileHint}</p>
        </div>
        <span className="text-sm text-accent">{t.presence.profileTitle} →</span>
      </Link>
    )
  }
  const scan = scanOf(values)
  const checks = Object.values(scan?.checks ?? {})
  const hidden = [...guide.fit.values()].filter((v) => v.level === 'hidden').length
  const open = guide.sections.flatMap((s) => s.items).flatMap((i, index) => {
    const v = guide.fit.get(i.id)!
    return v.level !== 'hidden' && status(i.id) === 'pending' ? [{ id: i.id, stage: v.stage, essential: i.priority === 'essential', index }] : []
  })
  return (
    <section className={`${panel} grid gap-6 p-5 ${hasPlan ? '' : 'lg:grid-cols-2'}`} aria-labelledby="profile-title">
      <div>
        <div className="flex items-center gap-3">
          <h2 id="profile-title" className="text-lg font-semibold">{t.presence.profileTitle}</h2>
          <Link to="/presencia/perfil" className="ml-auto text-sm text-accent underline">{t.presence.editProfile}</Link>
        </div>
        <ul className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {[...chips, ...nets].map((c) => <li key={c} className="rounded-full border border-line px-2.5 py-0.5 text-muted">{c}</li>)}
        </ul>
        <p className="mt-3 text-sm text-muted">{t.presence.profileHidden(hidden)}</p>
        {checks.length > 0 && <p className="mt-1 text-sm text-muted">{t.presence.scanSummary(checks.filter((c) => c.ok).length, checks.length)}</p>}
        {values.pages && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-muted">{t.presence.sitePages} ({values.pages.split('\n').length})</summary>
            <ul className="mt-1 space-y-0.5 text-xs">
              {values.pages.split('\n').map((line) => {
                const [title, url] = line.split(' | ')
                return <li key={line}><a href={url} target="_blank" rel="noreferrer" className="text-muted hover:text-ink hover:underline">{title}</a></li>
              })}
            </ul>
          </details>
        )}
      </div>
      {!hasPlan && <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">{t.presence.startHere}</h3>
        <ol className="space-y-1.5 text-sm">
          {startHere(a, open).map((i) => (
            <li key={i.id} className="flex items-center gap-2">
              <span className="w-14 shrink-0 font-mono text-xs text-muted">{t.presence.stage(i.stage)}</span>
              <Link to={itemHref(i.id)} className="hover:text-accent hover:underline">{ITEMS.get(i.id)?.title[lang]}</Link>
            </li>
          ))}
        </ol>
      </div>}
    </section>
  )
}

/** The tasks in scope: the AI plan's, or without one (Gratis, or none made yet) the business type's starter pack. */
const scopeOf = (plan: Plan | null, profile: Record<string, string>) =>
  plan?.ids ?? new Set([...starterPack(businessTypeOf(profile)), ...addedOf(profile)])

/** Overview: how to use the guide, progress per group and the business context. */
function Overview({ tenantId, context, status, progress, files, guide, plan, planJob }: {
  tenantId: string
  context: string
  status: (id: string) => ChecklistStatus
  progress: ChecklistProgress[]
  files: ChecklistFile[]
  guide: Guide
  plan: Plan | null
  planJob?: Job
}) {
  const { t, lang } = useT()
  const { tenantName } = useCurrent()
  const profile = progress.find((r) => r.itemId === PROFILE_ITEM)?.values
  // With a plan, the home counts only the plan's tasks: that is what this business needs.
  const ids = scopeOf(plan, profile ?? {})
  const inScope = (i: Item) => ids.has(i.id)
  const all = tally(guide.sections.flatMap((s) => s.items).filter(inScope), status)
  const stage = plan ? plan.stages[currentStage(plan, status)] : undefined
  const saved = progress.reduce((n, r) => n + Object.keys(r.values ?? {}).length, 0) + files.length
  return (
    <div className="space-y-8">
      <header className={`${panel} relative overflow-hidden p-6 sm:p-8`}>
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent/15 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-sky-400/10 blur-3xl" aria-hidden />
        <div className="relative flex flex-wrap items-center gap-8">
          <div className="min-w-64 flex-1">
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-accent">{t.presence.yourPresence}</p>
            <h1 className="text-3xl font-semibold sm:text-4xl">{tenantName || t.nav.presence}</h1>
            <p className="mt-3 max-w-2xl text-muted">{plan ? plan.priority || plan.summary : t.presence.intro}</p>
          </div>
          <Ring done={all.done} total={all.total} color="var(--color-accent)" label={t.nav.presence} size={132} />
        </div>
        <div className="relative mt-6 grid gap-3 sm:grid-cols-3">
          <Stat value={`${all.done}/${all.total}`} label={plan ? t.presence.planProgress(all.done, all.total) : t.presence.progress(all.done, all.total)} />
          {stage ? (
            <Stat value={<span className="text-xl">{all.done === all.total ? t.presence.planDone : stage.title || t.presence.addedByYou}</span>} label={t.presence.stageNow} />
          ) : (
            <Stat value={all.essentialLeft} label={t.presence.essentialLeft(all.essentialLeft)} />
          )}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg/50 px-4 py-3">
            <div>
              <div className="font-display text-2xl font-semibold">{saved}</div>
              <div className="text-xs text-muted">{t.presence.savedData(saved)}</div>
            </div>
            {saved > 0 && (
              <Button type="button" variant="secondary" onClick={() => downloadData(progress, files, context, lang)}>
                <span className="inline-flex items-center gap-2"><Glyph name="download" className="h-4 w-4" />{t.presence.exportData}</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <PlanPanel tenantId={tenantId} guide={guide} status={status} plan={plan} job={planJob} />

      {!plan && <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {t.presence.howTo.map((s, i) => (
          <li key={i} className={`${panel} flex gap-3 p-4 text-sm`}>
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/15 font-display font-semibold text-accent">{i + 1}</span>
            <span className="text-muted">{s}</span>
          </li>
        ))}
      </ol>}

      <ProfileCard guide={guide} values={profile ?? {}} status={status} hasPlan={!!plan} />

      <KitCard progress={progress} files={files} />

      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label={t.presence.sectionsNav}>
        {PRESENCE_GROUPS.map((g, n) => {
          const color = GROUP_COLOR[g.id]
          const secs = guide.sections.filter((s) => s.group === g.id && s.items.some(inScope))
          if (!secs.length) return null
          const c = tally(secs.flatMap((s) => s.items).filter(inScope), status)
          return (
            <li key={g.id}>
              <Link
                to={`/presencia/${g.id}`}
                style={tint(color)}
                className={`${panel} group block h-full p-5 transition hover:-translate-y-0.5 hover:border-[var(--g)]/60 hover:shadow-[0_8px_30px_-12px_var(--g)]`}
              >
                <div className="flex items-start gap-4">
                  <GroupIcon group={g.id} />
                  <div className="flex-1">
                    <p className="font-mono text-xs text-muted">0{n + 1}</p>
                    <h2 className="text-lg font-semibold leading-tight">{t.nav[g.label]}</h2>
                  </div>
                  <Ring done={c.done} total={c.total} color={color} label={t.nav[g.label]} size={52} />
                </div>
                <ul className="mt-5 space-y-2.5 text-sm">
                  {secs.map((s) => {
                    const sc = tally(s.items.filter(inScope), status)
                    return (
                      <li key={s.id} className="flex items-center gap-3">
                        <SectionIcon id={s.id} group={g.id} size="h-7 w-7" />
                        <span className="flex-1 text-muted group-hover:text-ink">{s.title[lang]}</span>
                        <span className="w-16"><Bar done={sc.done} total={sc.total} label={s.title[lang]} color={color} /></span>
                        <span className="w-10 text-right font-mono text-xs text-muted">{sc.done}/{sc.total}</span>
                      </li>
                    )
                  })}
                </ul>
              </Link>
            </li>
          )
        })}
      </ul>

      <BusinessContext key={tenantId} tenantId={tenantId} saved={context} />
    </div>
  )
}

export default function Presence() {
  const { tenantId, me } = useCurrent()
  const { t, lang } = useT()
  const { group } = useParams()
  const current = PRESENCE_GROUPS.find((g) => g.id === group)
  const [filter, setFilter] = useState<Filter>('all')
  const [showAll, setShowAll] = useState(false)
  const [hideDev, setHideDev] = useState(false)
  const planMine = useQuery({ queryKey: ['me', 'plan'], queryFn: () => api.myPlan() })
  const { tenantName } = useCurrent()
  // Bumped by "open all / close all" so every item remounts with the new default.
  const [openAll, setOpenAll] = useState({ open: false, key: 0 })
  const q = useQuery({ queryKey: ['checklist', tenantId], queryFn: () => api.checklist(tenantId), enabled: !!tenantId })
  const jobsQ = useQuery({
    queryKey: ['jobs', tenantId, 'presence'],
    queryFn: () => api.jobs({ tenantId }),
    enabled: !!tenantId,
    // A new draft or plan only shows up here once the list refetches; poll while one is running.
    refetchInterval: (query) => (query.state.data?.some((j) => ACTIVE.includes(j.status)) ? 3_000 : false),
  })
  // The plan is the latest presence-plan job that finished; a newer one still running shows as "preparing".
  const planJob = jobsQ.data?.find((j) => j.workflowId === PLAN_WORKFLOW)
  const okPlan = jobsQ.data?.find((j) => j.workflowId === PLAN_WORKFLOW && j.status === 'succeeded')
  const planQ = useQuery({ queryKey: ['job', okPlan?.id], queryFn: () => api.job(okPlan!.id), enabled: !!okPlan })
  const saveProfile = useAction((values: Record<string, string>) => api.setChecklist(PROFILE_ITEM, { tenantId, values }))
  const { hash } = useLocation()
  // A link to a task (#id) opens it and scrolls to it once the page has rendered, also from another group.
  useEffect(() => {
    if (!hash || q.isPending) return
    const el = document.getElementById(decodeURIComponent(hash.slice(1)))
    if (!el) return
    el.querySelector('details')?.setAttribute('open', '')
    el.closest('details')?.setAttribute('open', '') // a task set aside by the profile
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash, group, q.isPending])
  // Links from before the ids were English (/presencia/redes, #nap-canonico) keep working.
  const oldGroup = group ? (ID_MAP.groups as Record<string, string>)[group] : undefined
  const oldTask = hash ? (ID_MAP.tasks as Record<string, string>)[decodeURIComponent(hash.slice(1))] : undefined
  if (oldGroup || oldTask) return <Navigate to={`/presencia/${oldGroup ?? group ?? 'plan'}${oldTask ? `#${oldTask}` : hash}`} replace />
  if (group && !current) return <Navigate to="/presencia/plan" replace />
  const title = current ? t.nav[current.label] : t.nav.presence
  if (!tenantId) return <Page title={title}><PickTenant /></Page>
  // Waits for the plan too, so the page never flashes every task before narrowing to the plan.
  if (q.isPending || jobsQ.isPending || (okPlan && planQ.isPending)) return <Page title={title}><Loading /></Page>

  const rows = byItem(q.data?.progress ?? [])
  const context = q.data?.context ?? ''
  const profile = rows.get(PROFILE_ITEM)?.values ?? {}
  const guide = fitGuide(profile)
  // Every company answers the profile first; a new one is sent to the wizard from any guide page.
  if (!q.error && !profileSeen(profile)) return <Navigate to="/presencia/perfil" replace />
  const autoHidden = (id: string) => guide.fit.get(id)?.level === 'hidden' && rows.get(id)?.status !== 'done'
  const status = effectiveStatus(guide.fit, (id) => rows.get(id)?.status)
  const plan = readPlan(planQ.data?.steps.find((x) => x.stepId === 'write')?.output as PresencePlanOutput | undefined, addedOf(profile))
  const planIds = scopeOf(plan, profile)
  const inPlan = (id: string) => planIds.has(id)
  if (!current) {
    return (
      <section>
        <ErrorText error={q.error} />
        <Overview tenantId={tenantId} context={context} status={status} progress={q.data?.progress ?? []} files={q.data?.files ?? []} guide={guide} plan={plan} planJob={planJob} />
      </section>
    )
  }

  // shortcut: drafts come from the latest page of jobs, so a very old draft is only on the Jobs page.
  const lastDraft = new Map<string, Job>()
  for (const j of jobsQ.data ?? []) {
    const item = j.input.item
    if (j.workflowId === DRAFT_WORKFLOW && typeof item === 'string' && !lastDraft.has(item)) lastDraft.set(item, j)
  }
  const lastTask = new Map<string, Job>()
  for (const j of jobsQ.data ?? []) {
    const item = j.input.item
    if (j.workflowId === TASK_WORKFLOW && typeof item === 'string' && !lastTask.has(item)) lastTask.set(item, j)
  }
  // The company owner's plan decides on the server; an editor, or a plan still loading, gets the button and the
  // server's answer (a refusal falls back to the copy-paste prompt).
  const editorHere = me.companies?.find((c) => c.id === tenantId)?.role === 'editor'
  const hasAi = !planMine.data || editorHere || planMine.data.unlimited || !!planMine.data.limits.ai
  const pctx: PromptCtx = {
    business: tenantName,
    context,
    values: Object.fromEntries((q.data?.progress ?? []).map((r) => [r.itemId, r.values ?? {}])),
    done: (id) => status(id) === 'done',
  }
  const color = GROUP_COLOR[current.id]
  const index = PRESENCE_GROUPS.indexOf(current)
  const prev = PRESENCE_GROUPS[index - 1]
  const next = PRESENCE_GROUPS[index + 1]
  const sections = guide.sections.filter((s) => s.group === current.id)
  // Without "show all", a page shows only the plan's tasks; the rest is one click away.
  const scoped = (i: Item) => showAll || inPlan(i.id)
  const sum = tally(sections.flatMap((s) => s.items).filter(scoped), status)
  const offPlan = sections.flatMap((s) => s.items).filter((i) => !planIds.has(i.id) && !autoHidden(i.id)).length
  const planWhy = new Map(plan?.stages.flatMap((st) => st.tasks.map((x) => [x.id, x.why] as const)) ?? [])
  const addToPlan = (id: string) => saveProfile.mutate({ ...profile, 'plan-add': [...addedOf(profile), id].join(',') })
  const shown = (sec: Section, i: Item) =>
    scoped(i) &&
    !(hideDev && effortOf(sec.id, i.id).who === 'dev') &&
    !autoHidden(i.id) &&
    (filter === 'all' || (filter === 'essential' ? i.priority === 'essential' : filter === 'stage' ? guide.fit.get(i.id)?.stage === 1 : status(i.id) === 'pending'))
  const scan = scanOf(profile)
  const forceApply = (id: string) => saveProfile.mutate({ ...profile, force: [...guide.forced, id].join(',') })

  return (
    <section className="space-y-6" style={tint(color)}>
      <header className={`${panel} relative overflow-hidden p-6 sm:p-8`}>
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full opacity-20 blur-3xl" style={{ background: color }} aria-hidden />
        <div className="relative flex flex-wrap items-center gap-6">
          <GroupIcon group={current.id} size="h-16 w-16" />
          <div className="min-w-56 flex-1">
            <p className="font-mono text-xs text-muted">0{index + 1} / 0{PRESENCE_GROUPS.length}</p>
            <h1 className="text-3xl font-semibold">{title}</h1>
            <p className="mt-1 text-sm text-muted">
              {t.presence.progress(sum.done, sum.total)}
              {sum.essentialLeft > 0 && <> · {t.presence.essentialLeft(sum.essentialLeft)}</>}
            </p>
          </div>
          <Ring done={sum.done} total={sum.total} color={color} label={title} size={96} />
        </div>
        <nav className="relative mt-6 flex flex-wrap gap-2 text-sm" aria-label={t.presence.sectionsNav}>
          {sections.filter((s) => s.items.some(scoped)).map((s) => {
            const c = tally(s.items.filter(scoped), status)
            return (
              <a key={s.id} href={`#sec-${s.id}`} className="inline-flex items-center gap-2 rounded-full border border-line bg-bg/50 py-1 pl-1 pr-3 hover:border-[var(--g)]">
                <SectionIcon id={s.id} group={current.id} size="h-6 w-6" />
                {s.title[lang]}
                <span className="font-mono text-xs text-muted">{c.done}/{c.total}</span>
              </a>
            )
          })}
        </nav>
        {!context.trim() && (
          <p className="relative mt-5 flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-2 text-sm">
            <Glyph name="sparkle" className="h-4 w-4 text-amber-300" />
            <span><Link to="/presencia/plan" className="font-medium text-amber-200 underline">{t.presence.contextTitle}</Link>: {t.presence.contextMissing}</span>
          </p>
        )}
        <div className="relative mt-2"><ErrorText error={q.error} /></div>
      </header>

      <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-bg/85 px-3 py-2 text-sm backdrop-blur">
        <span className="text-muted">{t.presence.filterLabel}</span>
        <div className="flex rounded-lg bg-surface p-0.5">
          {(Object.keys(t.presence.filter) as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded-md px-3 py-1 transition-colors ${filter === f ? 'bg-[var(--g)]/20 font-medium text-ink' : 'text-muted hover:text-ink'}`}
            >
              {t.presence.filter[f]}
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={hideDev} onClick={() => setHideDev((v) => !v)} className={`rounded-md border px-3 py-1 ${hideDev ? 'border-[var(--g)] bg-[var(--g)]/20 text-ink' : 'border-dashed border-line text-muted hover:border-[var(--g)] hover:text-ink'}`}>
          {t.presence.hideDev}
        </button>
        {offPlan > 0 && (
          <button type="button" aria-pressed={showAll} onClick={() => setShowAll((v) => !v)} className="rounded-md border border-dashed border-line px-3 py-1 text-muted hover:border-[var(--g)] hover:text-ink">
            {showAll ? t.presence.onlyPlan : t.presence.showAll(offPlan)}
          </button>
        )}
        <span className="ml-auto flex gap-2">
          <Button variant="secondary" onClick={() => setOpenAll((o) => ({ open: true, key: o.key + 1 }))}>{t.presence.expandAll}</Button>
          <Button variant="secondary" onClick={() => setOpenAll((o) => ({ open: false, key: o.key + 1 }))}>{t.presence.collapseAll}</Button>
        </span>
      </div>

      {sections.map((s) => {
        const items = s.items.filter((i) => shown(s, i))
        const hidden = s.items.filter((i) => autoHidden(i.id))
        if (!items.length && (!hidden.length || !s.items.some(scoped))) return null
        const c = tally(s.items.filter(scoped), status)
        return (
          <section key={s.id} id={`sec-${s.id}`} className={`${panel} scroll-mt-20 p-5 sm:p-6`} aria-labelledby={`sec-title-${s.id}`}>
            <div className="mb-5 flex flex-wrap items-start gap-4">
              <SectionIcon id={s.id} group={current.id} size="h-12 w-12" />
              <div className="min-w-56 flex-1">
                <h2 id={`sec-title-${s.id}`} className="text-xl font-semibold">{s.title[lang]}</h2>
                <p className="mt-1 max-w-3xl text-sm text-muted">{s.summary[lang]}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <CopyButton text={sectionPrompt(s, s.items.filter(scoped), pctx)} label={t.presence.copyPrompt} />
                <span className="max-w-56 text-right text-xs text-muted">{t.presence.sectionPromptHint}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-sm text-muted">{c.done}/{c.total}</span>
                <Ring done={c.done} total={c.total} color={color} label={s.title[lang]} size={48} />
              </div>
            </div>
            <ul className="space-y-2">
              {items.map((i) => (
                <ItemRow
                  key={`${i.id}-${openAll.key}`}
                  section={s}
                  item={i}
                  row={rows.get(i.id)}
                  files={(q.data?.files ?? []).filter((f) => f.itemId === i.id)}
                  kitValues={rows.get(KIT_ITEM)?.values ?? {}}
                  languages={otherLanguages(rows.get(PROFILE_ITEM)?.values)}
                  kitFiles={(q.data?.files ?? []).filter((f) => f.itemId === KIT_ITEM)}
                  tenantId={tenantId}
                  open={openAll.open}
                  lastDraft={lastDraft.get(i.id)}
                  lastTask={lastTask.get(i.id)}
                  hasAi={hasAi}
                  prompt={() => taskPrompt(s, i, pctx)}
                  hasContext={!!context.trim()}
                  others={() => [profileText(guide.answers), savedData(q.data?.progress ?? [], i.id)].filter(Boolean).join('\n')}
                  verdict={guide.fit.get(i.id)}
                  planWhy={planWhy.get(i.id)}
                  onAddToPlan={!planIds.has(i.id) ? () => addToPlan(i.id) : undefined}
                  scan={scan?.checks[i.id]}
                />
              ))}
            </ul>
            {hidden.length > 0 && (
              <details className="mt-3 rounded-xl border border-dashed border-line px-4 py-2 text-sm">
                <summary className="cursor-pointer text-muted">{t.presence.notForYou(hidden.length)}</summary>
                <ul className="mt-2 space-y-2 pb-2">
                  {hidden.map((i) => {
                    const why = guide.fit.get(i.id)?.why
                    return (
                      <li key={i.id} id={i.id} className="flex flex-wrap items-center gap-3">
                        <span className="flex-1">
                          {i.title[lang]}
                          {why && <span className="block text-xs text-muted">{t.presence.because(WHY[why][lang])}</span>}
                        </span>
                        <Button type="button" variant="secondary" disabled={saveProfile.isPending} onClick={() => forceApply(i.id)}>{t.presence.forceApply}</Button>
                      </li>
                    )
                  })}
                </ul>
                <ErrorText error={saveProfile.error} />
              </details>
            )}
          </section>
        )
      })}

      <nav className="grid gap-3 sm:grid-cols-2" aria-label={t.nav.presence}>
        {prev ? (
          <Link to={`/presencia/${prev.id}`} className={`${panel} flex items-center gap-3 p-4 hover:border-muted/50`}>
            <span className="text-muted" aria-hidden>←</span>
            <GroupIcon group={prev.id} size="h-9 w-9" />
            <span className="font-medium">{t.nav[prev.label]}</span>
          </Link>
        ) : <span />}
        {next && (
          <Link to={`/presencia/${next.id}`} className={`${panel} flex items-center justify-end gap-3 p-4 text-right hover:border-muted/50`}>
            <span className="font-medium">{t.nav[next.label]}</span>
            <GroupIcon group={next.id} size="h-9 w-9" />
            <span className="text-muted" aria-hidden>→</span>
          </Link>
        )}
      </nav>
    </section>
  )
}
