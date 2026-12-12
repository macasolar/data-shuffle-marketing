import type { CompanyProgress } from '../api/types.ts'
import { effectiveStatus, effortOf, fitGuide, profileSeen, startHere } from './profile.ts'

/** The next pending tasks of one company, in "start here" order, with who does them and how long it takes. */
function nextOf(c: CompanyProgress, n: number) {
  const guide = fitGuide(c.profile)
  const saved = new Map(c.progress.map((p) => [p.itemId, p.status]))
  const status = effectiveStatus(guide.fit, (id) => saved.get(id))
  const items = guide.sections
    .flatMap((s) => s.items.map((i) => ({ id: i.id, title: i.title, essential: i.priority === 'essential', sectionId: s.id })))
    .filter((i) => status(i.id) === 'pending')
    .map((i, index) => ({ ...i, index, stage: guide.fit.get(i.id)!.stage }))
  return startHere(guide.answers, items, n).map((i) => ({ company: c, id: i.id, title: i.title, effort: effortOf(i.sectionId, i.id) }))
}

/** Up to `n` tasks across companies, taking turns so no company crowds the rest out. Companies without a profile are skipped. */
export function nextTasks(companies: CompanyProgress[], n = 5) {
  const lists = companies.filter((c) => profileSeen(c.profile)).map((c) => nextOf(c, n))
  const out: ReturnType<typeof nextOf> = []
  for (let i = 0; out.length < n && lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i] && out.length < n) out.push(l[i]!)
  return out
}
