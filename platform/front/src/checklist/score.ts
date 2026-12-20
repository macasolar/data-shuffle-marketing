// Presence score: 0 to 100 and five sub-scores, from the guide's progress. Each task weighs by priority
// (essential 3, recommended 2, optional 1); "not applicable" tasks leave the count; a task the website scan
// passes counts as done. Sections not listed in AREAS (ads, automation...) do not move the score.
import type { ChecklistStatus } from '../api/types.ts'
import type { Priority, Section } from './data.ts'

export const AREAS = ['data', 'maps', 'social', 'site', 'trust'] as const
export type Area = (typeof AREAS)[number]

const SECTION_AREA: Record<string, Area> = {
  business: 'data', access: 'data', domain: 'data', email: 'data', legal: 'data',
  'google-profile': 'maps', 'apple-maps': 'maps', directories: 'maps',
  meta: 'social', whatsapp: 'social', linkedin: 'social', tiktok: 'social', 'other-networks': 'social', 'automatic-messaging': 'social',
  site: 'site', seo: 'site', 'ai-answers': 'site', measurement: 'site',
}
/** Tasks that count for another area than their section's: reviews and trust signals. */
const ITEM_AREA: Record<string, Area> = {
  'gbp-reviews': 'trust', 'reviews-process': 'trust', 'reviews-reply-policy': 'trust', 'reviews-monitoring': 'trust',
  'follow-up-ask-review': 'trust', 'follow-up-review-alerts': 'trust', 'hosting-https': 'trust',
  'privacy-policy': 'trust', 'cookie-notice': 'trust', 'two-step-verification': 'trust',
}
const WEIGHT: Record<Priority, number> = { essential: 3, recommended: 2, optional: 1 }

export type Score = { total: number; areas: Record<Area, number | null> }

/** `status` is the guide's effective status; `scan` the website check results by task id, if any. */
export function presenceScore(sections: Section[], status: (id: string) => ChecklistStatus, scan?: Record<string, { ok: boolean }> | null): Score {
  const got = Object.fromEntries(AREAS.map((a) => [a, { done: 0, all: 0 }])) as Record<Area, { done: number; all: number }>
  for (const s of sections) {
    for (const i of s.items) {
      const area = ITEM_AREA[i.id] ?? SECTION_AREA[s.id]
      const st = status(i.id)
      if (!area || st === 'na') continue
      const w = WEIGHT[i.priority]
      got[area].all += w
      if (st === 'done' || scan?.[i.id]?.ok) got[area].done += w
    }
  }
  const areas = Object.fromEntries(AREAS.map((a) => [a, got[a].all ? Math.round((100 * got[a].done) / got[a].all) : null])) as Record<Area, number | null>
  const live = AREAS.map((a) => areas[a]).filter((v): v is number => v !== null)
  return { total: live.length ? Math.round(live.reduce((x, y) => x + y, 0) / live.length) : 0, areas }
}
