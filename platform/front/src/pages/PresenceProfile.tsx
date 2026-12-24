// The business profile wizard: the website (optional, checked on the spot), then one question per screen.
// Saved as the values of the reserved PROFILE_ITEM task, so the guide can hide and order tasks from it.
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api/client.ts'
import type { ChecklistFile, ChecklistProgress } from '../api/types.ts'
import { FileField } from '../checklist/FileField.tsx'
import { prefillFromSite } from '../checklist/prefill.ts'
import { usePlanRequest } from '../checklist/plan.ts'
import { effectiveStatus, fitGuide, NETWORK_LABEL, type Network, NETWORKS, LANGUAGE_NAME, LANGUAGES, otherLanguages, PROFILE_ITEM, QUESTIONS, suggestedNetworks } from '../checklist/profile.ts'
import { Glyph } from '../checklist/icons.tsx'
import { useAction, useCurrent } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Button, ErrorText, Loading, Page, PickTenant } from '../ui.tsx'

const panel = 'rounded-2xl border border-line bg-surface'
const choice = 'w-full rounded-xl border px-4 py-3 text-left transition-colors'

export default function PresenceProfile() {
  const { tenantId } = useCurrent()
  const { t, lang } = useT()
  const q = useQuery({ queryKey: ['checklist', tenantId], queryFn: () => api.checklist(tenantId), enabled: !!tenantId })
  if (!tenantId) return <Page title={t.presence.profileTitle}><PickTenant /></Page>
  if (q.isPending) return <Page title={t.presence.profileTitle}><Loading /></Page>
  const rows = q.data?.progress ?? []
  const saved = rows.find((r) => r.itemId === PROFILE_ITEM)?.values ?? {}
  const docs = (q.data?.files ?? []).filter((f) => f.itemId === PROFILE_ITEM && f.fieldId === DOCS_FIELD.id)
  return <Wizard key={tenantId} tenantId={tenantId} saved={saved} rows={rows} lang={lang} context={q.data?.context ?? ''} docs={docs} />
}

/** Documents about the business: the API reads their text for the AI. */
const DOCS_FIELD = {
  id: 'documents',
  name: 'documents',
  aliases: [] as string[],
  label: { es: 'Documentos del negocio', en: 'Business documents' },
  type: 'file' as const,
  accept: '.pdf,.docx,.pptx,.odt,.odp,.txt,.md,.csv',
  multiple: true,
}

/** What the API could read from each document. */
function DocsRead({ docs }: { docs: ChecklistFile[] }) {
  const { t } = useT()
  if (!docs.length) return null
  return (
    <ul className="space-y-1 text-xs">
      {docs.map((d) => (
        <li key={d.id} className={d.chars ? 'text-emerald-300' : 'text-amber-300'}>
          {d.name}: {d.chars ? t.presence.docChars(d.chars) : d.chars === 0 ? t.presence.docNoText : t.presence.docUnread}
        </li>
      ))}
    </ul>
  )
}

function Wizard({ tenantId, saved, rows, lang, context, docs }: {
  tenantId: string
  saved: Record<string, string>
  rows: ChecklistProgress[]
  lang: 'es' | 'en'
  context: string
  docs: ChecklistFile[]
}) {
  const { t } = useT()
  const navigate = useNavigate()
  const [values, setValues] = useState<Record<string, string>>(saved)
  const [url, setUrl] = useState(saved.site ?? '')
  const [social, setSocial] = useState<string[]>([])
  const [filled, setFilled] = useState<{ found: string[]; fields: number; tasks: number; pages: number } | null>(null)
  // -1 is the website, then the questions that apply to the answers so far, then networks, then the summary.
  // -2 the website, -1 the business's own text and documents, then the questions.
  const [step, setStep] = useState(-2)
  const [notes, setNotes] = useState(context)
  const saveNotes = useAction((text: string) => api.setChecklistContext(tenantId, text))
  const save = useAction((v: Record<string, string>) => api.setChecklist(PROFILE_ITEM, { tenantId, values: v }))
  const scan = useAction(async (u: string) => {
    const r = await api.scanSite(tenantId, u)
    // Fields the site answers (profiles, phone, email, pages) go straight into the guide, empty ones only.
    const { saves, fields } = prefillFromSite(r.url, r.found, rows)
    await Promise.all(saves.map((x) => api.setChecklist(x.itemId, { tenantId, values: x.values })))
    setSocial(r.social)
    setFilled({
      found: [...Object.keys(r.found.social).map((n) => NETWORK_LABEL[n as Network] ?? n), ...r.found.emails.slice(0, 1), ...r.found.phones.slice(0, 1)],
      fields,
      tasks: saves.length,
      pages: r.found.pages.length,
    })
    setValues((v) => ({
      ...v,
      site: r.url,
      scan: JSON.stringify({ url: r.url, checkedAt: r.checkedAt, checks: r.checks }),
      pages: r.found.pages.map((p) => `${p.title || p.kind} | ${p.url}`).join('\n').slice(0, 4000),
    }))
    setStep(-1)
  })

  const guide = fitGuide(values)
  const { answers } = guide
  const planRequest = usePlanRequest(tenantId, guide, effectiveStatus(guide.fit, (id) => rows.find((r) => r.itemId === id)?.status))
  const questions = QUESTIONS.filter((x) => !x.when || x.when(answers))
  const total = questions.length + 1
  const netStep = questions.length
  const done = step > netStep
  const langs = otherLanguages(values)
  const nets = new Set((values.networks ?? suggestedNetworks(answers, social).join(',')).split(',').filter(Boolean))

  const set = (key: string, value: string | undefined) =>
    setValues((v) => {
      const next = { ...v }
      if (value) next[key] = value
      else delete next[key]
      return next
    })
  const finish = (v: Record<string, string>) => {
    // Answers to questions that no longer apply (a "sells" left from an earlier model) are dropped.
    const asked = new Set(questions.map((x) => x.key as string))
    const kept = Object.fromEntries(Object.entries(v).filter(([k]) => asked.has(k) || !QUESTIONS.some((x) => x.key === k)))
    save.mutate({ ...kept, done: '1' }, { onSuccess: () => setStep(netStep + 1) })
  }
  const later = () => save.mutate({ ...values, done: values.done || 'skipped' }, { onSuccess: () => navigate('/presencia/plan') })

  const header = (
    <div className="mb-6 space-y-3">
      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="font-mono">{step === -2 ? t.presence.siteQ : step === -1 ? t.presence.materialQ : done ? t.presence.profileDone : t.presence.questionOf(step + 1, total)}</span>
        {!done && <button type="button" className="ml-auto underline hover:text-ink" onClick={later}>{t.presence.later}</button>}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.round(((step + 2) / (total + 2)) * 100)}%` }} />
      </div>
    </div>
  )

  let body
  if (step === -2) {
    body = (
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (url.trim()) scan.mutate(url.trim())
        }}
      >
        <h2 className="text-2xl font-semibold">{t.presence.siteQ}</h2>
        <p className="text-muted">{t.presence.siteHelp}</p>
        <label className="sr-only" htmlFor="site-url">{t.presence.siteQ}</label>
        <input
          id="site-url"
          className="w-full rounded-lg border border-line bg-bg px-3 py-2 placeholder:text-muted/60"
          placeholder={t.presence.sitePlaceholder}
          value={url}
          maxLength={300}
          onChange={(e) => setUrl(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={scan.isPending || !url.trim()}>{scan.isPending ? t.presence.scanning : t.presence.scan}</Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              set('site', undefined)
              set('scan', undefined)
              setStep(-1)
            }}
          >
            {t.presence.noSite}
          </Button>
        </div>
        <ErrorText error={scan.error} />
      </form>
    )
  } else if (step === -1) {
    body = (
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold">{t.presence.materialQ}</h2>
        <p className="text-muted">{t.presence.materialHelp}</p>
        <label className="sr-only" htmlFor="business-notes">{t.presence.materialQ}</label>
        <textarea
          id="business-notes"
          className="min-h-40 w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm placeholder:text-muted/60"
          maxLength={30_000}
          value={notes}
          placeholder={t.presence.contextPlaceholder}
          onChange={(e) => setNotes(e.target.value)}
        />
        <FileField field={DOCS_FIELD} files={docs} tenantId={tenantId} itemId={PROFILE_ITEM} label={DOCS_FIELD.label[lang]} />
        <DocsRead docs={docs} />
        <Button
          type="button"
          disabled={saveNotes.isPending}
          onClick={() => (notes.trim() === context.trim() ? setStep(0) : saveNotes.mutate(notes.trim(), { onSuccess: () => setStep(0) }))}
        >
          {t.presence.next}
        </Button>
        <ErrorText error={saveNotes.error} />
      </div>
    )
  } else if (step < netStep) {
    const question = questions[step]!
    const current = values[question.key]
    body = (
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold">{question.title[lang]}</h2>
        {question.help && <p className="text-muted">{question.help[lang]}</p>}
        <ul className="space-y-2">
          {question.options.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                aria-pressed={current === o.value}
                className={`${choice} ${current === o.value ? 'border-accent bg-accent/10' : 'border-line hover:border-muted/60'}`}
                onClick={() => {
                  set(question.key, o.value)
                  setStep(step + 1)
                }}
              >
                <span className="block font-medium">{o.label[lang]}</span>
                {o.example && <span className="mt-0.5 block text-sm text-muted">{o.example[lang]}</span>}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className={`${choice} border-dashed border-line text-muted hover:text-ink`}
              onClick={() => {
                set(question.key, undefined)
                setStep(step + 1)
              }}
            >
              {t.presence.unknown}
            </button>
          </li>
        </ul>
      </div>
    )
  } else if (!done) {
    body = (
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold">{t.presence.networksQ}</h2>
        <p className="text-muted">{t.presence.networksHelp}</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {NETWORKS.map((n) => (
            <label key={n} className={`${choice} flex cursor-pointer items-center gap-3 ${nets.has(n) ? 'border-accent bg-accent/10' : 'border-line'}`}>
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--color-accent)]"
                checked={nets.has(n)}
                onChange={(e) => {
                  const next = new Set(nets)
                  if (e.target.checked) next.add(n)
                  else next.delete(n)
                  set('networks', NETWORKS.filter((x) => next.has(x)).join(',') || 'none')
                }}
              />
              {NETWORK_LABEL[n]}
            </label>
          ))}
        </div>
        <h3 className="pt-2 text-lg font-semibold">{t.presence.languagesQ}</h3>
        <p className="text-muted">{t.presence.languagesHelp}</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {LANGUAGES.filter((l) => l !== values.language).map((l) => (
            <label key={l} className={`${choice} flex cursor-pointer items-center gap-3 ${langs.includes(l) ? 'border-accent bg-accent/10' : 'border-line'}`}>
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--color-accent)]"
                checked={langs.includes(l)}
                onChange={(e) => set('languages', (e.target.checked ? [...langs, l] : langs.filter((x) => x !== l)).join(',') || undefined)}
              />
              {LANGUAGE_NAME[l]![lang]}
            </label>
          ))}
        </div>
        <Button type="button" disabled={save.isPending} onClick={() => finish({ ...values, networks: [...nets].join(',') || 'none' })}>
          {t.presence.next}
        </Button>
        <ErrorText error={save.error} />
      </div>
    )
  } else {
    const { fit } = fitGuide(values)
    const verdicts = [...fit.values()]
    const hidden = verdicts.filter((v) => v.level === 'hidden').length
    const lowered = verdicts.filter((v) => v.level === 'lower').length
    body = (
      <div className="space-y-4">
        <h2 className="flex items-center gap-2 text-2xl font-semibold"><Glyph name="check" className="h-6 w-6 text-emerald-300" />{t.presence.profileDone}</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>{t.presence.profileHidden(hidden)}</li>
          <li>{t.presence.profileLowered(lowered)}</li>
        </ul>
        <p className="text-muted">{t.presence.createPlanHint}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled={planRequest.isPending} onClick={() => planRequest.mutate(undefined, { onSuccess: () => navigate('/presencia/plan') })}>
            <span className="inline-flex items-center gap-2"><Glyph name="sparkle" className="h-4 w-4" />{t.presence.createPlan}</span>
          </Button>
          <Link to="/presencia/plan" className="text-sm text-muted underline hover:text-ink">{t.presence.goToGuide}</Link>
        </div>
        <ErrorText error={planRequest.error} />
      </div>
    )
  }

  return (
    <section className="mx-auto max-w-2xl">
      <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-accent">{t.presence.profileTitle}</p>
      {step === -2 && <p className="mb-6 text-muted">{t.presence.profileIntro}</p>}
      {filled && step === -1 && (
        <p className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-400/5 px-4 py-3 text-sm">
          {t.presence.siteRead(filled.pages)} {filled.found.length > 0 && <>{t.presence.siteFound(filled.found.join(', '))} </>}
          {t.presence.siteFilled(filled.fields, filled.tasks)}
        </p>
      )}
      <div className={`${panel} p-6 sm:p-8`}>
        {header}
        {body}
        {step > -2 && !done && (
          <button type="button" className="mt-6 text-sm text-muted underline hover:text-ink" onClick={() => setStep(step - 1)}>← {t.presence.back}</button>
        )}
      </div>
    </section>
  )
}
