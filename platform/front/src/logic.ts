// Pure logic shared by components, kept apart so component files only export components.
import { defaultUrlTransform, type UrlTransform } from 'react-markdown'
import type { InputField, JobStep, Role, WorkflowEn } from './api/types.ts'
import type { Dict, Lang } from './i18n.tsx'

const ALL: Role[] = ['platform_admin', 'tenant_admin', 'reviewer']
const ADMINS: Role[] = ['platform_admin', 'tenant_admin']

/** The menu per role. The backend enforces roles; the menu only hides what a role cannot use. */
export const NAV: { to: string; label: keyof Dict['nav']; roles: Role[] }[] = [
  { to: '/', label: 'home', roles: ALL },
  { to: '/nuevo', label: 'newJob', roles: ALL },
  { to: '/trabajos', label: 'jobs', roles: ALL },
  { to: '/en-vivo', label: 'live', roles: ['platform_admin'] },
  { to: '/contactos', label: 'leads', roles: ALL },
  { to: '/resultados', label: 'results', roles: ALL },
  { to: '/costos', label: 'costs', roles: ALL },
  { to: '/flujos', label: 'workflows', roles: ALL },
  { to: '/conocimiento', label: 'knowledge', roles: ALL },
  { to: '/conexiones', label: 'connections', roles: ADMINS },
  { to: '/clientes', label: 'clients', roles: ADMINS },
]

/** A workflow's title, description and fields in the chosen language: en.yaml text when present, else the yaml Spanish. */
export function localize<T extends { title: string; description: string | null }>(w: T, en: WorkflowEn | undefined, lang: Lang) {
  if (lang !== 'en' || !en) return w
  return { ...w, title: en.title, description: en.description ?? w.description }
}

export function localizeFields(fields: InputField[], en: WorkflowEn | undefined, lang: Lang): InputField[] {
  if (lang !== 'en' || !en?.fields) return fields
  return fields.map((f) => {
    const e = en.fields?.[f.name]
    if (!e) return f
    const label = (value: string) => e.options?.[value]
    return {
      ...f,
      label: e.label ?? f.label,
      // Option values are data and stay; only their display label changes.
      options: f.options?.map((o) =>
        typeof o === 'string' ? (label(o) ? { value: o, label: label(o)! } : o) : { ...o, label: label(o.value) ?? o.label },
      ),
    }
  })
}

/** The job input from the form: strings, string[] for multiselect, number, boolean; empty optional values left out. */
export function readInput(form: HTMLFormElement, fields: InputField[]): { input: Record<string, unknown>; missing: string[] } {
  const data = new FormData(form)
  const input: Record<string, unknown> = {}
  const missing: string[] = []
  for (const f of fields) {
    if (f.type === 'boolean') {
      input[f.name] = data.get(f.name) === 'on'
      continue
    }
    const value = f.type === 'multiselect' ? data.getAll(f.name).map(String) : String(data.get(f.name) ?? '').trim()
    if (value.length === 0) {
      if (f.required) missing.push(f.label)
      continue
    }
    input[f.name] = f.type === 'number' ? Number(value) : value
  }
  return { input, missing }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export type OutputKind = 'social' | 'article' | 'review' | 'check' | 'audit' | 'plan' | 'other'

/** Which schema a step output follows, from its shape (steps do not carry the schema name). */
export function outputKind(o: unknown): OutputKind {
  if (!isObj(o)) return 'other'
  if (Array.isArray(o.posts)) return 'social'
  if (typeof o.body === 'string' && typeof o.slug === 'string') return 'article'
  if (typeof o.verdict === 'string' && Array.isArray(o.issues)) return 'review'
  if (Array.isArray(o.results) && typeof o.passed === 'boolean') return 'check'
  if (typeof o.score === 'number' && Array.isArray(o.findings)) return 'audit'
  if (Array.isArray(o.slots)) return 'plan'
  return 'other'
}

/** The post text with its first line replaced by the chosen hook (the text always starts with the hook). */
export const withHook = (text: string, hook: string) => [hook, ...text.split('\n').slice(1)].join('\n')

/** The output an approval edits: its `target`, else the closest earlier step with content. */
export function approvalTarget(step: JobStep, steps: JobStep[]) {
  if (step.target) return steps.find((s) => s.stepId === step.target) ?? null
  const before = steps.slice(0, steps.indexOf(step)).reverse()
  return before.find((s) => ['social', 'article'].includes(outputKind(s.output))) ?? null
}

/**
 * URLs in model markdown: an image loads only when it is one of the job's own media (by file name), never from
 * elsewhere (a tracking pixel would load in the reviewer's session); links keep react-markdown's sanitizer.
 */
export const articleUrls =
  (byName: Map<string, string>): UrlTransform =>
  (url, key) =>
    key === 'src' ? (byName.get(url.split(/[/\\]/).pop() ?? url) ?? null) : defaultUrlTransform(url)
