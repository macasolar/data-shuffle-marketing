import { expect, test } from 'vitest'
import { planInput, readPlan } from './plan.ts'
import { fitGuide } from './profile.ts'

test('the catalogue sent to the AI leaves out tasks the profile rules out, and carries status and stage', () => {
  const guide = fitGuide({ model: 'online' })
  const { perfil, tareas } = planInput(guide, (id) => (id === 'spf' ? 'done' : 'pending'))
  expect(perfil).toContain('100% en línea')
  expect(tareas).not.toMatch(/^google-cuenta /m)
  expect(tareas).toMatch(/^spf \| .* \| done$/m)
})

test('the plan keeps only real task ids, once each, and adds hand-picked tasks at the end', () => {
  const plan = readPlan(
    {
      resumen: 'r',
      prioridad: 'p',
      etapas: [
        { titulo: 'Uno', objetivo: 'o', tareas: [{ id: 'spf', motivo: 'm' }, { id: 'inventada', motivo: 'x' }, { id: 'spf', motivo: 'otra vez' }] },
        { titulo: 'Vacía', objetivo: 'o', tareas: [{ id: 'inventada', motivo: 'x' }] },
      ],
      faltantes: [],
    },
    ['dmarc', 'spf', 'tampoco'],
  )!
  expect(plan.stages.map((s) => [s.title, s.tasks.map((x) => x.id)])).toEqual([['Uno', ['spf']], ['', ['dmarc']]])
  expect([...plan.ids]).toEqual(['spf', 'dmarc'])
  expect(readPlan(undefined)).toBeNull()
})
