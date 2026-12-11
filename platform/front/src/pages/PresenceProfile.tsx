// The business profile wizard: the website (optional, checked on the spot), then one question per screen.
// Saved as the values of the reserved PROFILE_ITEM task, so the guide can hide and order tasks from it.
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api/client.ts'
import { fitGuide, NETWORK_LABEL, NETWORKS, PROFILE_ITEM, QUESTIONS, suggestedNetworks } from '../checklist/profile.ts'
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
  const saved = q.data?.progress.find((r) => r.itemId === PROFILE_ITEM)?.values ?? {}
  return <Wizard key={tenantId} tenantId={tenantId} saved={saved} lang={lang} />
}

function Wizard({ tenantId, saved, lang }: { tenantId: string; saved: Record<string, string>; lang: 'es' | 'en' }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [values, setValues] = useState<Record<string, string>>(saved)
  const [url, setUrl] = useState(saved.site ?? '')
  const [social, setSocial] = useState<string[]>([])
  // -1 is the website, then the questions that apply to the answers so far, then networks, then the summary.
  const [step, setStep] = useState(-1)
  const save = useAction((v: Record<string, string>) => api.setChecklist(PROFILE_ITEM, { tenantId, values: v }))
  const scan = useAction(async (u: string) => {
    const r = await api.scanSite(tenantId, u)
    const { social: found, ...kept } = r
    setSocial(found)
    setValues((v) => ({ ...v, site: r.url, scan: JSON.stringify(kept) }))
    setStep(0)
  })

  const { answers } = fitGuide(values)
  const questions = QUESTIONS.filter((x) => !x.when || x.when(answers))
  const total = questions.length + 1
  const netStep = questions.length
  const done = step > netStep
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
  const later = () => save.mutate({ ...values, done: values.done || 'skipped' }, { onSuccess: () => navigate('/presencia') })

  const header = (
    <div className="mb-6 space-y-3">
      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="font-mono">{step < 0 ? t.presence.siteQ : done ? t.presence.profileDone : t.presence.questionOf(step + 1, total)}</span>
        {!done && <button type="button" className="ml-auto underline hover:text-ink" onClick={later}>{t.presence.later}</button>}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.round(((step + 1) / (total + 1)) * 100)}%` }} />
      </div>
    </div>
  )

  let body
  if (step < 0) {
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
              setStep(0)
            }}
          >
            {t.presence.noSite}
          </Button>
        </div>
        <ErrorText error={scan.error} />
      </form>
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
        <Link to="/presencia" className="inline-block rounded-lg bg-accent px-4 py-2 font-medium text-bg hover:opacity-90">{t.presence.goToGuide}</Link>
      </div>
    )
  }

  return (
    <section className="mx-auto max-w-2xl">
      <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-accent">{t.presence.profileTitle}</p>
      {step < 0 && <p className="mb-6 text-muted">{t.presence.profileIntro}</p>}
      <div className={`${panel} p-6 sm:p-8`}>
        {header}
        {body}
        {step >= 0 && !done && (
          <button type="button" className="mt-6 text-sm text-muted underline hover:text-ink" onClick={() => setStep(step - 1)}>← {t.presence.back}</button>
        )}
      </div>
    </section>
  )
}
