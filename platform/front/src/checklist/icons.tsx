// Icons for the online presence guide: line glyphs drawn here (no icon dependency) and simple tiles
// for the platforms. The tiles are plain letters and shapes in each brand's colour, not official artwork.
import type { ReactNode } from 'react'
import { GROUP_COLOR, type PresenceGroup } from '../logic.ts'


const GLYPHS: Record<string, ReactNode> = {
  layers: (
    <>
      <path d="m12 3 9 4.5-9 4.5-9-4.5z" />
      <path d="m3 12 9 4.5 9-4.5" />
      <path d="m3 16.5 9 4.5 9-4.5" />
    </>
  ),
  monitor: (
    <>
      <rect x="2.5" y="3.5" width="19" height="13" rx="2" />
      <path d="M8 21h8M12 16.5V21" />
    </>
  ),
  pin: (
    <>
      <path d="M19.5 10c0 5.5-7.5 11.5-7.5 11.5S4.5 15.5 4.5 10a7.5 7.5 0 0 1 15 0z" />
      <circle cx="12" cy="10" r="2.75" />
    </>
  ),
  chat: (
    <>
      <path d="M20.5 14.5a2 2 0 0 1-2 2H8l-4.5 4V5.5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2z" />
      <path d="M8 9h8M8 12.5h5" />
    </>
  ),
  trend: (
    <>
      <path d="m21.5 7-8 8-5-5-6 6" />
      <path d="M15.5 7h6v6" />
    </>
  ),
  briefcase: (
    <>
      <rect x="2.5" y="7" width="19" height="13.5" rx="2" />
      <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2.5 13h19" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7.5a4 4 0 0 1 8 0V11M12 15v2" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M2.5 12h19M12 2.5c2.6 2.6 3.8 6 3.8 9.5s-1.2 6.9-3.8 9.5c-2.6-2.6-3.8-6-3.8-9.5s1.2-6.9 3.8-9.5z" />
    </>
  ),
  mail: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="2" />
      <path d="m3 6.5 9 6.5 9-6.5" />
    </>
  ),
  shield: (
    <>
      <path d="M12 21.5s8-3.8 8-10V5.2L12 2.5 4 5.2v6.3c0 6.2 8 10 8 10z" />
      <path d="m8.8 12 2.2 2.2 4.2-4.4" />
    </>
  ),
  browser: (
    <>
      <rect x="2.5" y="3.5" width="19" height="17" rx="2" />
      <path d="M2.5 8.5h19" />
      <circle cx="5.75" cy="6" r=".6" fill="currentColor" />
      <circle cx="8" cy="6" r=".6" fill="currentColor" />
      <path d="M7 13h10M7 16.5h6" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="7" />
      <path d="m21 21-5.5-5.5M7.5 10.5h6" />
    </>
  ),
  chart: (
    <>
      <path d="M3 3v18h18" />
      <path d="M7.5 17v-4M12 17V8.5M16.5 17v-6.5M21 17V5" />
    </>
  ),
  share: (
    <>
      <circle cx="18" cy="5" r="2.75" />
      <circle cx="6" cy="12" r="2.75" />
      <circle cx="18" cy="19" r="2.75" />
      <path d="m8.4 13.4 7.2 4.2M15.6 6.4l-7.2 4.2" />
    </>
  ),
  megaphone: (
    <>
      <path d="M3 10.5v3l14 5V5.5z" />
      <path d="M17 9a3 3 0 0 1 0 6M7 14.5l1.2 4.5a1.5 1.5 0 0 0 2.9-.8L10 15.6" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4.5" width="18" height="17" rx="2" />
      <path d="M16 2.5v4M8 2.5v4M3 10h18M8 14h2M14 14h2M8 17.5h2" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  sparkle: <path d="M12 3c.5 4.5 2.5 6.5 7 7-4.5.5-6.5 2.5-7 7-.5-4.5-2.5-6.5-7-7 4.5-.5 6.5-2.5 7-7zM19 16c.2 1.6.9 2.3 2.5 2.5-1.6.2-2.3.9-2.5 2.5-.2-1.6-.9-2.3-2.5-2.5 1.6-.2 2.3-.9 2.5-2.5z" />,
  download: <path d="M12 3.5v12M7 11l5 5 5-5M4 20.5h16" />,
  palette: (
    <>
      <path d="M12 2.5a9.5 9.5 0 1 0 0 19c1.4 0 2-1 1.6-2.1-.5-1.2.3-2.4 1.6-2.4H18a3.5 3.5 0 0 0 3.5-3.5C21.5 7.4 17.2 2.5 12 2.5z" />
      <circle cx="7.5" cy="11" r="1.2" fill="currentColor" />
      <circle cx="10" cy="7" r="1.2" fill="currentColor" />
      <circle cx="14.5" cy="7" r="1.2" fill="currentColor" />
    </>
  ),
  typeface: <path d="M4 20 10 4h1.5L17.5 20M6.2 14.5h9.1M17 20h4M2.5 20h4" />,
  image: (
    <>
      <rect x="3" y="3.5" width="18" height="17" rx="2" />
      <circle cx="9" cy="9" r="1.8" />
      <path d="m21 15.5-5-5-11 10" />
    </>
  ),
  qr: <path d="M3.5 3.5h6v6h-6zM14.5 3.5h6v6h-6zM3.5 14.5h6v6h-6zM14.5 14.5h2.5v2.5h-2.5zM18 18h2.5v2.5H18zM14.5 20.5h1M20.5 14.5v1" />,
  bolt: <path d="M13 2.5 4.5 13.5H12l-1 8 8.5-11H12z" />,
  send: (
    <>
      <path d="M21.5 2.5 10.5 13.5" />
      <path d="m21.5 2.5-7 19-4-8-8-4z" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20.5a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.7a3.5 3.5 0 0 1 0 6.6M18.5 14.3a6.5 6.5 0 0 1 3 6.2" />
    </>
  ),
  plug: (
    <>
      <path d="M9 2.5v5M15 2.5v5" />
      <path d="M6 7.5h12v3a6 6 0 0 1-12 0z" />
      <path d="M12 16.5v5" />
    </>
  ),
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
}
export type GlyphName = keyof typeof GLYPHS

export function Glyph({ name, className = 'h-5 w-5' }: { name: GlyphName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {GLYPHS[name]}
    </svg>
  )
}

const GROUP_GLYPH: Record<PresenceGroup, GlyphName> = { base: 'layers', web: 'monitor', local: 'pin', social: 'chat', growth: 'trend', automation: 'bolt' }

const SECTION_GLYPH: Record<string, GlyphName> = {
  business: 'briefcase',
  access: 'lock',
  domain: 'globe',
  email: 'mail',
  legal: 'shield',
  site: 'browser',
  seo: 'search',
  measurement: 'chart',
  'ai-answers': 'sparkle',
  directories: 'pin',
  whatsapp: 'chat',
  'other-networks': 'share',
  advertising: 'megaphone',
  operations: 'calendar',
  'email-marketing': 'send',
  'automatic-emails': 'mail',
  crm: 'users',
  'automatic-messaging': 'chat',
  bookings: 'calendar',
  'follow-up': 'star',
  connectors: 'plug',
}

const BRANDS: Record<string, ReactNode> = {
  'google-profile': (
    <svg viewBox="0 0 40 40" aria-hidden className="h-full w-full">
      <rect width="40" height="40" rx="10" fill="#fff" />
      <path d="M29.5 20.3c0-.7-.1-1.4-.2-2H20v3.9h5.3a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.4z" fill="#4285F4" />
      <path d="M20 30c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1h-3.3v2.6A10 10 0 0 0 20 30z" fill="#34A853" />
      <path d="M14.4 22a6 6 0 0 1 0-3.9v-2.6h-3.3a10 10 0 0 0 0 9.1z" fill="#FBBC05" />
      <path d="M20 13.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 11.1 15.5l3.3 2.6c.8-2.4 3-4.2 5.6-4.2z" fill="#EA4335" />
    </svg>
  ),
  meta: (
    <svg viewBox="0 0 40 40" aria-hidden className="h-full w-full">
      <rect width="40" height="40" rx="10" fill="#0866FF" />
      <path d="M9 22.5c0-4.5 2.2-8 5-8 4 0 7.5 11 11.5 11 2.3 0 3.5-2 3.5-4.5 0-4-2.2-6.5-4.5-6.5-4 0-7 11-11 11-2.6 0-4.5-1.5-4.5-3z" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinejoin="round" />
    </svg>
  ),
  linkedin: (
    <svg viewBox="0 0 40 40" aria-hidden className="h-full w-full">
      <rect width="40" height="40" rx="10" fill="#0A66C2" />
      <rect x="10" y="16.5" width="4" height="13" rx="1" fill="#fff" />
      <circle cx="12" cy="11.8" r="2.4" fill="#fff" />
      <path d="M18 16.5h3.8v1.9c.8-1.3 2.3-2.2 4.2-2.2 3.2 0 4.5 2 4.5 5.4v7.9h-4v-7c0-1.7-.6-2.8-2.1-2.8-1.6 0-2.4 1.2-2.4 2.8v7H18z" fill="#fff" />
    </svg>
  ),
  'apple-maps': (
    <svg viewBox="0 0 40 40" aria-hidden className="h-full w-full">
      <rect width="40" height="40" rx="10" fill="#f2f2f7" />
      <path d="M0 26 40 14v8L0 34z" fill="#fff" />
      <path d="M0 26 40 14" stroke="#c7c7cc" strokeWidth="1" />
      <path d="M28 11.5c0 4.8-8 13-8 13s-8-8.2-8-13a8 8 0 0 1 16 0z" fill="#ff3b30" />
      <circle cx="20" cy="11.5" r="3" fill="#fff" />
    </svg>
  ),
  tiktok: (
    <svg viewBox="0 0 40 40" aria-hidden className="h-full w-full">
      <rect width="40" height="40" rx="10" fill="#111" />
      {[
        ['#25F4EE', -0.8],
        ['#FE2C55', 0.8],
        ['#fff', 0],
      ].map(([color, d]) => (
        <path
          key={color as string}
          transform={`translate(${d} ${d})`}
          d="M22 9.5v14.2a4.7 4.7 0 1 1-4.7-4.7M22 9.5c.6 3.2 2.8 5.2 6 5.4"
          fill="none"
          stroke={color as string}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      ))}
    </svg>
  ),
}

/** A tinted rounded tile holding a glyph in the group's colour. */
function Tile({ color, glyph, size }: { color: string; glyph: GlyphName; size: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${size}`}
      style={{ color, background: `${color}1f`, ['--tw-ring-color' as string]: `${color}40` }}
    >
      <Glyph name={glyph} className="h-[55%] w-[55%]" />
    </span>
  )
}

export function GroupIcon({ group, size = 'h-11 w-11' }: { group: PresenceGroup; size?: string }) {
  return <Tile color={GROUP_COLOR[group]} glyph={GROUP_GLYPH[group]} size={size} />
}

/** A platform section gets its brand tile; the rest a glyph tile in the group's colour. */
export function SectionIcon({ id, group, size = 'h-10 w-10' }: { id: string; group: PresenceGroup; size?: string }) {
  const brand = BRANDS[id]
  if (brand) return <span className={`inline-block shrink-0 overflow-hidden rounded-xl ${size}`}>{brand}</span>
  return <Tile color={GROUP_COLOR[group]} glyph={SECTION_GLYPH[id] ?? 'check'} size={size} />
}

/** A circular progress meter with the percentage in the middle. */
export function Ring({ done, total, color, label, size = 72 }: { done: number; total: number; color: string; label: string; size?: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  const r = 15.5
  const c = 2 * Math.PI * r
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="18" cy="18" r={r} fill="none" stroke="var(--color-line)" strokeWidth="3" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * c} ${c}`}
          className="transition-[stroke-dasharray] duration-500"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-display text-sm font-semibold">{pct}%</span>
    </div>
  )
}
