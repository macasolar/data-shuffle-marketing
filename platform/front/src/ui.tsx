import type React from 'react'
import { useEffect, useState } from 'react'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import { ApiError } from './api/client.ts'
import { setLocale } from './format.ts'
import { DICTS, type Lang, LANG_KEY, LangContext, useT } from './i18n.tsx'

const input = 'mt-1 w-full rounded-md border border-line bg-bg px-3 py-2 text-sm text-ink placeholder:text-muted'

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  const styles = {
    // Dark text on the accent: white on #e8503a is under 4.5:1.
    primary: 'bg-accent text-bg hover:brightness-110',
    secondary: 'border border-line bg-surface text-ink hover:bg-line',
    danger: 'border border-red-400/60 bg-surface text-red-300 hover:bg-red-400/10',
  }[variant]
  return (
    <button
      type="button"
      className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...props}
    />
  )
}

export function Field({ label, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="text-sm text-muted">{label}</span>
      <input className={input} {...props} />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

export function TextArea({ label, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return (
    <label className="block">
      <span className="text-sm text-muted">{label}</span>
      <textarea className={input} rows={3} {...props} />
    </label>
  )
}

export function Select({ label, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="block">
      <span className="text-sm text-muted">{label}</span>
      <select className={input} {...props}>
        {children}
      </select>
    </label>
  )
}

export function ErrorText({ error }: { error: unknown }) {
  const { t } = useT()
  if (!error) return null
  return (
    <p role="alert" className="text-sm text-red-300">
      {error instanceof ApiError ? (t.apiErrors[error.code] ?? error.message) : error instanceof Error ? error.message : t.common.unexpectedError}
    </p>
  )
}

export function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {actions}
      </div>
      {children}
    </section>
  )
}

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`overflow-x-auto rounded-lg border border-line bg-surface p-4 ${className}`}>{children}</div>
)

export const Empty = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted">{children}</p>

/** Shown to the platform admin on screens that need one tenant while "all tenants" is selected. */
export const PickTenant = () => <Empty>{useT().t.common.pickTenant}</Empty>

export const Loading = () => <p className="text-sm text-muted">{useT().t.common.loading}</p>

/** The chosen language for everything below it, kept in localStorage; Spanish unless English was picked. */
/** A saved choice wins; otherwise Spanish when the browser's first language is Spanish, else English. */
export function initialLang(): Lang {
  // ?lang=en|es (links from the homepage site) wins and is kept.
  const asked = new URLSearchParams(window.location.search).get('lang')
  if (asked === 'es' || asked === 'en') {
    localStorage.setItem(LANG_KEY, asked)
    return asked
  }
  const saved = localStorage.getItem(LANG_KEY)
  if (saved === 'es' || saved === 'en') return saved
  return navigator.languages?.[0]?.toLowerCase().startsWith('es') ? 'es' : 'en'
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setState] = useState<Lang>(initialLang)
  const t = DICTS[lang]
  setLocale(t.locale) // before children render, so the fmt* helpers format in this language
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const setLang = (l: Lang) => {
    localStorage.setItem(LANG_KEY, l)
    setState(l)
  }
  return <LangContext value={{ t, lang, setLang }}>{children}</LangContext>
}

/** ES | EN: the chosen language is kept in localStorage. */
export function LangSwitch() {
  const { t, lang, setLang } = useT()
  return (
    <div role="group" aria-label={t.common.language} className="flex overflow-hidden rounded-md border border-line text-xs">
      {(['es', 'en'] as Lang[]).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          className={`px-2 py-1 font-medium ${lang === l ? 'bg-accent text-bg' : 'bg-surface text-muted hover:bg-line'}`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

const TONE = {
  ok: 'bg-emerald-400/15 text-emerald-300',
  warn: 'bg-amber-400/15 text-amber-300',
  bad: 'bg-red-400/15 text-red-300',
  info: 'bg-sky-400/15 text-sky-300',
  off: 'bg-line text-muted',
}
const STATUS_TONE: Record<string, keyof typeof TONE> = {
  succeeded: 'ok', pass: 'ok', confirmed: 'ok', approve: 'ok', low: 'info',
  awaiting_approval: 'warn', waiting_budget: 'warn', fix: 'warn', proposed: 'warn', medium: 'warn',
  failed: 'bad', over_budget: 'bad', fail: 'bad', high: 'bad', reject: 'bad', rejected: 'bad',
  running: 'info', queued: 'info',
}

/** A status pill: the label is the translated text, the tone comes from the raw value. */
export function Status({ value, label }: { value: string; label?: string }) {
  return <span className={`whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${TONE[STATUS_TONE[value] ?? 'off']}`}>{label ?? value}</span>
}

/** A table that scrolls sideways inside its card on phones. */
export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-muted">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="whitespace-nowrap border-b border-line px-2 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_td]:border-b [&_td]:border-line/60 [&_td]:px-2 [&_td]:py-2">{children}</tbody>
      </table>
    </div>
  )
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <Card className="h-full">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-mono text-2xl tabular-nums">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </Card>
  )
}
