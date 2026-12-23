// Pure logic shared by components, kept apart so component files only export components.
import { defaultUrlTransform, type UrlTransform } from 'react-markdown'
import type { InputField, JobStep, Role, WorkflowEn } from './api/types.ts'
import type { Dict, Lang } from './i18n.tsx'

const ALL: Role[] = ['platform_admin', 'tenant_admin', 'reviewer']
/** The online presence area: everyone, members included. */
const PRESENCE: Role[] = [...ALL, 'member']
const ADMINS: Role[] = ['platform_admin', 'tenant_admin']

/** Job statuses that will still change: pages poll while a job is in one. */
export const ACTIVE: string[] = ['queued', 'running', 'waiting_budget']

/** The areas of the portal; each has its own menu row. A role sees an area only if it has a menu entry there. */
export type Area = 'presence' | 'marketing' | 'admin'
export const AREA_HOME: Record<Area, string> = { presence: '/presencia', marketing: '/', admin: '/admin' }
/** Areas left out of the area switcher for now; their pages still open by URL. */
export const HIDDEN_AREAS: Area[] = ['marketing']
/** Only same-site paths (one leading slash), so a `next` parameter cannot send the user to another site. */
export const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') && !n.includes('\\') ? n : AREA_HOME.presence)
export const areaOf = (path: string): Area => (path.startsWith('/presencia') ? 'presence' : path.startsWith('/admin') ? 'admin' : 'marketing')

/** Online presence groups, in guide order; sections.json tags each section with one of these ids. */
export const PRESENCE_GROUPS = [
  { id: 'base', label: 'presenceBase' },
  { id: 'web', label: 'presenceWeb' },
  { id: 'local', label: 'presenceLocal' },
  { id: 'social', label: 'presenceSocial' },
  { id: 'growth', label: 'presenceGrowth' },
  { id: 'automation', label: 'presenceAutomation' },
] as const satisfies { id: string; label: keyof Dict['nav'] }[]
export type PresenceGroup = (typeof PRESENCE_GROUPS)[number]['id']

/** One colour per group, used for its icons, rings and bars. */
export const GROUP_COLOR: Record<PresenceGroup, string> = {
  base: '#f5b54a',
  web: '#38bdf8',
  local: '#34d399',
  social: '#a78bfa',
  growth: '#e8503a',
  automation: '#2dd4bf',
}

/** The same colours darkened for light backgrounds (print, emails, light surfaces). */
export const GROUP_COLOR_LIGHT: Record<PresenceGroup, string> = { base: '#c98a12', web: '#0284c7', local: '#059669', social: '#7c3aed', growth: '#d03c27', automation: '#0d9488' }
/** The brand kit's own colour. */
export const KIT_COLOR = '#f472b6'

/** The menu per role. The backend enforces roles; the menu only hides what a role cannot use. */
export const NAV: { to: string; label: keyof Dict['nav']; roles: Role[]; area: Area }[] = [
  { to: '/presencia', label: 'presenceDashboard', roles: PRESENCE, area: 'presence' },
  { to: '/presencia/plan', label: 'presenceHome', roles: PRESENCE, area: 'presence' },
  { to: '/presencia/kit', label: 'presenceKit', roles: PRESENCE, area: 'presence' },
  { to: '/presencia/empresa', label: 'presenceCompany', roles: PRESENCE, area: 'presence' },
  { to: '/presencia/historial', label: 'presenceHistory', roles: PRESENCE, area: 'presence' },
  { to: '/presencia/cuenta', label: 'account', roles: PRESENCE, area: 'presence' },
  ...PRESENCE_GROUPS.map((g) => ({ to: `/presencia/${g.id}`, label: g.label, roles: PRESENCE, area: 'presence' as const })),
  { to: '/', label: 'home', roles: ALL, area: 'marketing' },
  { to: '/nuevo', label: 'newJob', roles: ALL, area: 'marketing' },
  { to: '/trabajos', label: 'jobs', roles: ALL, area: 'marketing' },
  { to: '/en-vivo', label: 'live', roles: ['platform_admin'], area: 'marketing' },
  { to: '/contactos', label: 'leads', roles: ALL, area: 'marketing' },
  { to: '/resultados', label: 'results', roles: ALL, area: 'marketing' },
  { to: '/costos', label: 'costs', roles: ALL, area: 'marketing' },
  { to: '/flujos', label: 'workflows', roles: ALL, area: 'marketing' },
  { to: '/conocimiento', label: 'knowledge', roles: ALL, area: 'marketing' },
  { to: '/conexiones', label: 'connections', roles: ADMINS, area: 'marketing' },
  { to: '/clientes', label: 'clients', roles: ADMINS, area: 'marketing' },
  { to: '/admin', label: 'members', roles: ['platform_admin'], area: 'admin' },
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

export type OutputKind = 'social' | 'article' | 'review' | 'check' | 'audit' | 'plan' | 'fields' | 'other'

/** Which schema a step output follows, from its shape (steps do not carry the schema name). */
export function outputKind(o: unknown): OutputKind {
  if (!isObj(o)) return 'other'
  if (Array.isArray(o.posts)) return 'social'
  if (typeof o.body === 'string' && typeof o.slug === 'string') return 'article'
  if (typeof o.verdict === 'string' && Array.isArray(o.issues)) return 'review'
  if (Array.isArray(o.results) && typeof o.passed === 'boolean') return 'check'
  if (typeof o.score === 'number' && Array.isArray(o.findings)) return 'audit'
  if (Array.isArray(o.slots)) return 'plan'
  if (Array.isArray(o.campos) && Array.isArray(o.faltantes)) return 'fields'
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
