// The online-presence checklist: content in sections.json (both languages), progress from the API.
// Ids are English and frozen (stored per tenant); `name` is unique and may change, the old one then moves to `aliases`.
// A removed task or field is kept with `retired: true`, so its stored values stay readable.
import type { ChecklistProgress, ChecklistStatus } from '../api/types.ts'
import type { Lang } from '../i18n.tsx'
import type { PresenceGroup } from '../logic.ts'
import { KIT_ITEM, kitText } from './kit.ts'
import raw from './sections.json'

type Text = Record<Lang, string>
type List = Record<Lang, string[]>
export type Priority = 'essential' | 'recommended' | 'optional'
/** A piece of data the task asks for. Its id keys the saved value, so never rename one. */
export type Field = {
  id: string
  /** Unique across the catalogue, dotted lower_snake (business.nap.public_name). */
  name: string
  aliases: string[]
  retired?: boolean
  label: Text
  hint?: Text
  /** A file field holds uploads (logo, photos, documents) instead of text. */
  type?: 'text' | 'file'
  /** The file input's accept list, e.g. "image/*". */
  accept?: string
  multiple?: boolean
  /** A public image: its files can be shared as a login-free link. Never for documents. */
  public?: boolean
  /** Brand kit slots this field lives in: shown and edited there, so it is stored once. */
  kit?: string[]
  /** Public copy (description, bio, tagline...): also written in the business's other languages, saved as `<id>@<lang>`. */
  copy?: boolean
}
export const isFile = (f: Field) => f.type === 'file'
export type Item = {
  id: string
  name: string
  aliases: string[]
  retired?: boolean
  title: Text
  why: Text
  steps: List
  fields: Field[]
  links: { label: string; url: string }[]
  priority: Priority
  dependsOn?: string[]
  /** What the task is and what done looks like. */
  description?: Text
  /** Where the work is done: the tool's own page, not a help article. */
  doAt?: { label: string; url: string }[]
  /** Tasks linked by nature (same data, the other half of a setup), both ways not required. */
  related?: string[]
  /** A longer how-to per step, same order and length as steps. */
  stepDetails?: List
}
export type Section = { id: string; name: string; aliases: string[]; retired?: boolean; group: PresenceGroup; title: Text; summary: Text; items: Item[] }

export const SECTIONS = raw as Section[]
export const ITEMS = new Map(SECTIONS.flatMap((s) => s.items.map((i) => [i.id, i] as const)))
const GROUP_OF = new Map(SECTIONS.flatMap((s) => s.items.map((i) => [i.id, s.group] as const)))

/** The page and anchor of a task, so links work across groups. */
export const itemHref = (id: string) => `/presencia/${GROUP_OF.get(id) ?? ''}#${id}`

/** Done and applicable counts; "not applicable" items leave the total. */
export function tally(items: Item[], status: (id: string) => ChecklistStatus) {
  let done = 0
  let total = 0
  let essentialLeft = 0
  for (const i of items) {
    const s = status(i.id)
    if (s === 'na') continue
    total++
    if (s === 'done') done++
    else if (i.priority === 'essential') essentialLeft++
  }
  return { done, total, essentialLeft }
}

export const byItem = (rows: ChecklistProgress[]) => new Map(rows.map((r) => [r.itemId, r]))

const MAX_SAVED = 20_000 // keeps the prompt small; the nearest data is what drafts need most

/** The brand kit first, then every value saved in the other tasks, one `task / field: value` line each, Spanish names. */
export function savedData(rows: ChecklistProgress[], exceptItem?: string) {
  const kit = kitText(rows.find((r) => r.itemId === KIT_ITEM))
  const lines: string[] = kit ? [kit] : []
  for (const r of rows) {
    const item = ITEMS.get(r.itemId)
    if (!item || r.itemId === exceptItem) continue
    for (const [fid, v] of Object.entries(r.values ?? {})) {
      const label = item.fields.find((f) => f.id === fid)?.label.es ?? fid
      lines.push(`${item.title.es} / ${label}: ${v}`)
    }
  }
  return lines.join('\n').slice(0, MAX_SAVED)
}

/**
 * The presence-fields job input. Always the Spanish text: the prompts are Spanish; the model writes in
 * the business's own language. The note and values are the ones on screen, saved or not.
 */
export const draftInput = (section: Section, item: Item, note: string, values: Record<string, string>, others: string) => ({
  item: item.id,
  seccion: section.title.es,
  tarea: item.title.es,
  // The AI writes text only; file fields are left to the person, kit fields come from the kit (in datos).
  campos: item.fields.filter((f) => !isFile(f) && !f.kit).map((f) => `- ${f.id}: ${f.label.es}${f.hint ? ` (${f.hint.es})` : ''}`).join('\n'),
  valores: item.fields.filter((f) => values[f.id]?.trim()).map((f) => `${f.id}: ${values[f.id]!.trim()}`).join('\n'),
  datos: others,
  pasos: item.steps.es.map((s, i) => `${i + 1}. ${s}`).join('\n'),
  notas: note.trim(),
})
