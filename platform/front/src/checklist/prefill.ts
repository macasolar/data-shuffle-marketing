// What the website check found, put into the guide's task fields. Only empty fields are filled: whatever
// the client already wrote stays. Nothing is marked done; the client reviews and ticks.
import type { ChecklistProgress, SiteFound } from '../api/types.ts'

type Target = [itemId: string, fieldId: string]
const WEBSITE: Target[] = [
  ['gbp-datos-principales', 'website'], ['meta-facebook-informacion', 'website'], ['linkedin-pagina', 'website'],
  ['tiktok-perfil', 'website'], ['apple-business', 'main-website'],
]
const PHONE: Target[] = [['nap-canonico', 'main-phone'], ['canales-contacto', 'phone-for-tel'], ['gbp-datos-principales', 'phone'], ['meta-facebook-informacion', 'phone']]
const WHATSAPP: Target[] = [['nap-canonico', 'whatsapp-number'], ['canales-contacto', 'whatsapp-number-for-wa-me']]
const EMAIL: Target[] = [['dominio-propio', 'contact-email'], ['meta-facebook-informacion', 'contact-email']]
const ALL_PROFILES: Target[] = [['datos-estructurados-negocio', 'sameas-urls'], ['gbp-datos-principales', 'social-links']]
/** Per network: the field, and whether it takes the handle or the full URL. */
const PROFILE: Record<string, [itemId: string, fieldId: string, use: 'handle' | 'url']> = {
  facebook: ['meta-facebook-pagina', 'username', 'handle'],
  instagram: ['meta-instagram-perfil', 'username', 'handle'],
  linkedin: ['linkedin-pagina', 'public-url', 'url'],
  tiktok: ['tiktok-perfil', 'username', 'handle'],
  youtube: ['youtube-canal', 'channel-name-and-handle', 'handle'],
  x: ['otras-x', 'handle', 'handle'],
  threads: ['otras-threads', 'handle', 'handle'],
}

/** Every (task, field) this module can write, for the content test. */
export const PREFILL_TARGETS: Target[] = [
  ...WEBSITE, ...PHONE, ...WHATSAPP, ...EMAIL, ...ALL_PROFILES,
  ...Object.values(PROFILE).map(([i, f]) => [i, f] as Target),
  ['meta-whatsapp-enlaces', 'base-link'], ['arquitectura-paginas', 'list-of-pages-and-urls'],
  ['politica-privacidad', 'published-url'], ['terminos-uso', 'published-url'], ['open-graph', 'default-image'],
]

/** The saves to make: per task, its current values plus the new ones for fields that are empty. */
export function prefillFromSite(site: string, found: SiteFound, rows: ChecklistProgress[]) {
  const fill: [Target, string][] = []
  const put = (targets: Target[], value: string | undefined) => value && targets.forEach((t) => fill.push([t, value]))
  put(WEBSITE, site)
  put(PHONE, found.phones[0])
  put(WHATSAPP, found.whatsapp[0] && `+${found.whatsapp[0]}`)
  put([['meta-whatsapp-enlaces', 'base-link']], found.whatsapp[0] && `https://wa.me/${found.whatsapp[0]}`)
  put(EMAIL, found.emails[0])
  put(ALL_PROFILES, Object.values(found.social).map((p) => p.url).join('\n'))
  for (const [network, p] of Object.entries(found.social)) {
    const target = PROFILE[network]
    if (target) put([[target[0], target[1]]], p[target[2]])
  }
  put([['arquitectura-paginas', 'list-of-pages-and-urls']], found.pages.map((p) => `${p.title || p.kind} - ${p.url}`).join('\n'))
  put([['politica-privacidad', 'published-url']], found.pages.find((p) => p.kind === 'privacy')?.url)
  put([['terminos-uso', 'published-url']], found.pages.find((p) => p.kind === 'terms')?.url)
  put([['open-graph', 'default-image']], found.ogImage)

  const saved = new Map(rows.map((r) => [r.itemId, r.values ?? {}]))
  const out = new Map<string, Record<string, string>>()
  let fields = 0
  for (const [[itemId, fieldId], value] of fill) {
    const current = out.get(itemId) ?? { ...saved.get(itemId) }
    if (current[fieldId]?.trim()) continue
    current[fieldId] = value.slice(0, 4000)
    out.set(itemId, current)
    fields++
  }
  return { saves: [...out].map(([itemId, values]) => ({ itemId, values })), fields }
}
