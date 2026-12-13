// What the website check found, put into the guide's task fields. Only empty fields are filled: whatever
// the client already wrote stays. Nothing is marked done; the client reviews and ticks.
import type { ChecklistProgress, SiteFound } from '../api/types.ts'

type Target = [itemId: string, fieldId: string]
const WEBSITE: Target[] = [
  ['gbp-main-details', 'website'], ['meta-facebook-info', 'website'], ['linkedin-page', 'website'],
  ['tiktok-profile', 'website'], ['apple-business', 'main-website'],
]
const PHONE: Target[] = [['business-nap', 'main-phone'], ['contact-channels', 'phone-for-tel'], ['gbp-main-details', 'phone'], ['meta-facebook-info', 'phone']]
const WHATSAPP: Target[] = [['business-nap', 'whatsapp-number'], ['contact-channels', 'whatsapp-number-for-wa-me']]
const EMAIL: Target[] = [['own-domain', 'contact-email'], ['meta-facebook-info', 'contact-email']]
const ALL_PROFILES: Target[] = [['business-structured-data', 'sameas-urls'], ['gbp-main-details', 'social-links']]
/** Per network: the field, and whether it takes the handle or the full URL. */
const PROFILE: Record<string, [itemId: string, fieldId: string, use: 'handle' | 'url']> = {
  facebook: ['meta-facebook-page', 'username', 'handle'],
  instagram: ['meta-instagram-profile', 'username', 'handle'],
  linkedin: ['linkedin-page', 'public-url', 'url'],
  tiktok: ['tiktok-profile', 'username', 'handle'],
  youtube: ['youtube-channel', 'channel-name-and-handle', 'handle'],
  x: ['other-x', 'handle', 'handle'],
  threads: ['other-threads', 'handle', 'handle'],
}

/** Every (task, field) this module can write, for the content test. */
export const PREFILL_TARGETS: Target[] = [
  ...WEBSITE, ...PHONE, ...WHATSAPP, ...EMAIL, ...ALL_PROFILES,
  ...Object.values(PROFILE).map(([i, f]) => [i, f] as Target),
  ['meta-whatsapp-links', 'base-link'], ['page-architecture', 'list-of-pages-and-urls'],
  ['privacy-policy', 'published-url'], ['terms-of-use', 'published-url'], ['open-graph', 'default-image'],
]

/** The saves to make: per task, its current values plus the new ones for fields that are empty. */
export function prefillFromSite(site: string, found: SiteFound, rows: ChecklistProgress[]) {
  const fill: [Target, string][] = []
  const put = (targets: Target[], value: string | undefined) => value && targets.forEach((t) => fill.push([t, value]))
  put(WEBSITE, site)
  put(PHONE, found.phones[0])
  put(WHATSAPP, found.whatsapp[0] && `+${found.whatsapp[0]}`)
  put([['meta-whatsapp-links', 'base-link']], found.whatsapp[0] && `https://wa.me/${found.whatsapp[0]}`)
  put(EMAIL, found.emails[0])
  put(ALL_PROFILES, Object.values(found.social).map((p) => p.url).join('\n'))
  for (const [network, p] of Object.entries(found.social)) {
    const target = PROFILE[network]
    if (target) put([[target[0], target[1]]], p[target[2]])
  }
  put([['page-architecture', 'list-of-pages-and-urls']], found.pages.map((p) => `${p.title || p.kind} - ${p.url}`).join('\n'))
  put([['privacy-policy', 'published-url']], found.pages.find((p) => p.kind === 'privacy')?.url)
  put([['terms-of-use', 'published-url']], found.pages.find((p) => p.kind === 'terms')?.url)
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
