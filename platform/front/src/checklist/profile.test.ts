import { describe, expect, test } from 'vitest'
import { ITEMS } from './data.ts'
import { devBrief, fitGuide, profileText, startHere, suggestedNetworks } from './profile.ts'

const hidden = (values: Record<string, string>) => [...fitGuide(values).fit].filter(([, v]) => v.level === 'hidden').map(([id]) => id)

describe('business profile', () => {
  test('no answers hide or lower nothing', () => {
    expect([...fitGuide({}).fit.values()].every((v) => v.level === 'applies')).toBe(true)
  })

  test('an online-only business loses the map and in-person tasks, a local one keeps them', () => {
    expect(hidden({ model: 'online' })).toEqual(expect.arrayContaining(['google-cuenta', 'waze', 'apple-business']))
    expect(hidden({ model: 'local', visits: 'come' })).not.toContain('google-cuenta')
    expect(hidden({ model: 'local', visits: 'go' })).toContain('waze')
  })

  test('networks hide the ones left out, never the account safety tasks, and a forced task comes back', () => {
    const h = hidden({ networks: 'linkedin' })
    expect(h).toEqual(expect.arrayContaining(['meta-facebook-pagina', 'meta-instagram-profesional', 'youtube-canal']))
    expect(h).not.toContain('linkedin-pagina')
    expect(h).not.toContain('dos-administradores')
    expect(hidden({ networks: 'linkedin', force: 'youtube-canal' })).not.toContain('youtube-canal')
  })

  test('a lowered task drops one priority level', () => {
    const g = fitGuide({ customers: 'b2c' })
    const item = g.sections.find((s) => s.id === 'linkedin')!.items.find((i) => i.id === 'linkedin-pagina')!
    expect(g.fit.get('linkedin-pagina')?.level).toBe('lower')
    expect(item.priority).not.toBe(ITEMS.get('linkedin-pagina')!.priority)
  })

  test('start here goes by stage, then the goal, then essentials', () => {
    const items = [
      { id: 'a', stage: 2 as const, essential: true, index: 0 },
      { id: 'gbp-resenas', stage: 2 as const, essential: false, index: 1 },
      { id: 'b', stage: 1 as const, essential: false, index: 2 },
    ]
    expect(startHere({ goal: 'visits' }, items).map((i) => i.id)).toEqual(['b', 'gbp-resenas', 'a'])
  })

  test('website links and the customer type preselect networks', () => {
    expect(suggestedNetworks({ customers: 'b2b' }, ['https://www.tiktok.com/@sol'])).toEqual(['whatsapp', 'linkedin', 'tiktok'])
  })

  test('the developer brief carries the steps and the links; the profile text is Spanish', () => {
    const text = devBrief(ITEMS.get('spf')!, 'es', 'Sol')
    expect(text.startsWith('Sol: ')).toBe(true)
    expect(text).toContain('1. ')
    expect(text).toContain('https://')
    expect(profileText({ model: 'local', networks: 'facebook' })).toContain('Redes: Facebook')
  })
})
