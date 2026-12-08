import type { JobStatus, WorkflowSummary } from './api/types.ts'

// shortcut: the locale is module state set by LangProvider on render, so a component that formats re-renders only if it also reads useT()
let locale = 'es-PA'
export const setLocale = (l: string) => {
  locale = l
}

/** Form values as strings, keyed by input name. */
export const formValues = (form: HTMLFormElement) => Object.fromEntries(new FormData(form)) as Record<string, string>

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) : '-'

export const fmtUsd = (n: number | null | undefined) =>
  `US$ ${(n ?? 0).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: (n ?? 0) < 1 ? 4 : 2 })}`

export const fmtPct = (n: number) => `${Math.round(n * 100)} %`

export const fmtInt = (n: number | null | undefined) => (n ?? 0).toLocaleString(locale)

export function fmtDuration(ms: number | null | undefined) {
  if (ms === null || ms === undefined) return '-'
  if (ms < 1000) return `${Math.round(ms)} ms`
  const s = ms / 1000
  return s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`
}

/** Today in Panama as YYYY-MM-DD. */
export const todayPa = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Panama' })

/** Jobs that can still be stopped, and jobs that can be run again. */
export const CANCELLABLE: JobStatus[] = ['queued', 'running', 'awaiting_approval', 'waiting_budget']
export const RETRYABLE: JobStatus[] = ['failed', 'cancelled', 'over_budget']

/** The version a new job runs when none is named: the tenant's active one, else the highest. */
export const defaultVersion = (w: WorkflowSummary) => w.activeVersion ?? Math.max(...w.versions.map((v) => v.version))
