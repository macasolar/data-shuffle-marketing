// The AI plan of the online presence: what the portal sends to the presence-plan workflow, and how its
// answer is read back. The plan is the latest presence-plan job's output; tasks added by hand live in the
// business profile (`plan-add`).
import { api } from '../api/client.ts'
import type { ChecklistStatus, PresencePlanOutput } from '../api/types.ts'
import { useAction } from '../hooks.ts'
import { ITEMS } from './data.ts'
import { type fitGuide, profileText } from './profile.ts'

export const PLAN_WORKFLOW = 'presence-plan'

type Guide = ReturnType<typeof fitGuide>

/** The job input: the profile in words, and one line per task that applies (`id | sección | tarea | prioridad | etapa | estado`). */
export function planInput(guide: Guide, status: (id: string) => ChecklistStatus) {
  const lines = guide.sections.flatMap((s) =>
    s.items.flatMap((i) => {
      const v = guide.fit.get(i.id)!
      return v.level === 'hidden' ? [] : [`${i.id} | ${s.title.es} | ${i.title.es} | ${i.priority} | ${v.stage} | ${status(i.id)}`]
    }),
  )
  return { perfil: profileText(guide.answers), tareas: lines.join('\n') }
}

export type PlanStage = { title: string; goal: string; tasks: { id: string; why: string }[] }
export type Plan = { summary: string; priority: string; stages: PlanStage[]; missing: PresencePlanOutput['faltantes']; ids: Set<string> }

/** The model's answer, keeping only real task ids, each once, and stages that still have a task. */
export function readPlan(out: PresencePlanOutput | undefined, added: string[] = []): Plan | null {
  if (!out?.etapas) return null
  const ids = new Set<string>()
  const stages = out.etapas
    .map((e) => ({
      title: e.titulo,
      goal: e.objetivo,
      tasks: e.tareas.filter((t) => ITEMS.has(t.id) && !ids.has(t.id) && ids.add(t.id)).map((t) => ({ id: t.id, why: t.motivo })),
    }))
    .filter((e) => e.tasks.length)
  const extra = added.filter((id) => ITEMS.has(id) && !ids.has(id))
  extra.forEach((id) => ids.add(id))
  if (extra.length) stages.push({ title: '', goal: '', tasks: extra.map((id) => ({ id, why: '' })) })
  return { summary: out.resumen, priority: out.prioridad, stages, missing: out.faltantes ?? [], ids }
}

/** Ids added to the plan by hand, stored as a comma list in the profile. */
export const addedOf = (values: Record<string, string> | undefined) => (values?.['plan-add'] ?? '').split(',').filter(Boolean)

/** The first stage with something left to do is where the business is now. */
export const currentStage = (plan: Plan, status: (id: string) => ChecklistStatus) =>
  Math.max(0, plan.stages.findIndex((s) => s.tasks.some((t) => status(t.id) === 'pending')))

/** Starts a plan job from what the guide knows; the API adds the website and document text. */
export function usePlanRequest(tenantId: string, guide: Guide, status: (id: string) => ChecklistStatus) {
  return useAction(() => {
    const { perfil, tareas } = planInput(guide, status)
    return api.createPlan(tenantId, perfil, tareas)
  })
}
