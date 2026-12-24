// The brand kit: the one place for logos, colours, fonts, images, voice and rules. Stored like a checklist task
// under KIT_ITEM (text in its values, uploads in its files), so the API needs nothing new. Slot ids are storage
// keys: never rename one.
import type { ChecklistProgress } from '../api/types.ts'
import type { Lang } from '../i18n.tsx'
import specs from './kit-specs.json'

export const KIT_ITEM = 'media-kit'

type Text = Record<Lang, string>
export type SlotKind = 'file' | 'text' | 'long' | 'colors' | 'font'
export type KitSlot = { id: string; kind: SlotKind; label: Text; hint?: Text; accept?: string; multiple?: boolean; /** Images that get a login-free link (Copy link). Never documents. Same list as back kit-slots.ts. */ public?: boolean; /** Public copy: also written in the other languages (`slot@lang`). Same slots as back kit-slots.ts. */ copy?: boolean }
export type KitSection = { id: string; title: Text; intro: Text; slots: KitSlot[] }

const IMG = 'image/*'
const LOGO = 'image/png,image/svg+xml,image/webp,image/jpeg'
const VEC = 'image/svg+xml,application/pdf,application/postscript,.ai,.eps'
const VID = 'video/mp4,video/quicktime,video/webm'

const PUBLIC_SLOTS = new Set(['logo-primary', 'logo-dark', 'logo-symbol', 'favicon', 'app-icon', 'profile-picture', 'social-default', 'cover-google', 'cover-facebook', 'cover-linkedin', 'cover-youtube', 'cover-x', 'cover-team', 'highlight-covers', 'photos', 'photo-storefront', 'photos-team', 'qr-reviews', 'qr-whatsapp'])
const file = (id: string, es: string, en: string, accept = IMG, multiple = false, hint?: Text): KitSlot => ({ id, kind: 'file', label: { es, en }, accept, multiple, hint, public: PUBLIC_SLOTS.has(id) })
const COPY_SLOTS = new Set(['tagline', 'sample-phrases', 'hashtags'])
const text = (id: string, kind: 'text' | 'long', es: string, en: string, hint?: Text): KitSlot => ({ id, kind, label: { es, en }, hint, ...(COPY_SLOTS.has(id) && { copy: true }) })

export const KIT_SECTIONS: KitSection[] = [
  {
    id: 'logos',
    title: { es: 'Logos', en: 'Logos' },
    intro: {
      es: 'Todas las versiones del logo en un solo lugar. Cada perfil, portada y documento sale de aquí.',
      en: 'Every version of the logo in one place. Every profile, cover and document comes from here.',
    },
    slots: [
      file('logo-primary', 'Logo principal', 'Main logo', LOGO, false, { es: 'PNG transparente o SVG, en alta resolución.', en: 'Transparent PNG or SVG, high resolution.' }),
      file('logo-dark', 'Logo para fondo oscuro', 'Logo for dark backgrounds', LOGO),
      file('logo-symbol', 'Isotipo cuadrado', 'Square symbol', LOGO, false, { es: 'El símbolo solo, para fotos de perfil y avatares.', en: 'The symbol alone, for profile pictures and avatars.' }),
      file('logo-vector', 'Archivos vectoriales originales', 'Original vector files', VEC, true),
      file('favicon', 'Favicon', 'Favicon', 'image/*,.ico'),
      file('app-icon', 'Icono de app (apple-touch-icon)', 'App icon (apple-touch-icon)', 'image/png'),
      text('logo-usage', 'long', 'Reglas de uso del logo', 'Logo usage rules', {
        es: 'Tamaño mínimo, área de respeto, fondos permitidos y lo que nunca se hace (deformar, cambiar colores, sombras).',
        en: 'Minimum size, clear space, allowed backgrounds and what is never done (stretching, recolouring, shadows).',
      }),
    ],
  },
  {
    id: 'colors',
    title: { es: 'Colores', en: 'Colours' },
    intro: {
      es: 'La paleta con su función. El contraste se calcula solo para saber qué texto se lee sobre cada color.',
      en: 'The palette and what each colour is for. Contrast is calculated so you know which text reads on each colour.',
    },
    slots: [
      { id: 'colors', kind: 'colors', label: { es: 'Paleta', en: 'Palette' } },
      text('color-usage', 'long', 'Cómo se usan los colores', 'How the colours are used', {
        es: 'Proporciones, combinaciones aprobadas y las que no.',
        en: 'Proportions, approved combinations and the ones to avoid.',
      }),
    ],
  },
  {
    id: 'type',
    title: { es: 'Tipografía', en: 'Typography' },
    intro: {
      es: 'Las fuentes de títulos y de texto. Si es de Google Fonts, la vista previa la carga sola.',
      en: 'The heading and body fonts. If it is on Google Fonts, the preview loads it automatically.',
    },
    slots: [
      { id: 'font-heading', kind: 'font', label: { es: 'Fuente de títulos', en: 'Heading font' } },
      { id: 'font-body', kind: 'font', label: { es: 'Fuente de texto', en: 'Body font' } },
      text('font-notes', 'long', 'Pesos, tamaños y licencia', 'Weights, sizes and licence'),
    ],
  },
  {
    id: 'profiles',
    title: { es: 'Perfiles y portadas', en: 'Profiles and covers' },
    intro: {
      es: 'La foto de perfil común a todas las redes y la portada de cada una, cada una en su medida.',
      en: 'The profile picture shared by every network and each network cover, each in its own size.',
    },
    slots: [
      file('profile-picture', 'Foto de perfil', 'Profile picture', IMG, false, { es: 'Cuadrada; se recorta en círculo en casi todas las redes.', en: 'Square; most networks crop it to a circle.' }),
      file('social-default', 'Imagen para compartir (1200 x 630)', 'Share image (1200 x 630)', IMG, false, { es: 'La que se ve al compartir un enlace del sitio.', en: 'The one shown when a link to the site is shared.' }),
      file('cover-google', 'Portada de Google', 'Google cover', IMG),
      file('cover-facebook', 'Portada de Facebook', 'Facebook cover', IMG),
      file('cover-linkedin', 'Portada de LinkedIn', 'LinkedIn cover', IMG),
      file('cover-youtube', 'Banner de YouTube', 'YouTube banner', IMG),
      file('cover-x', 'Encabezado de X', 'X header', IMG),
      file('cover-team', 'Portadas para perfiles del equipo', 'Covers for team profiles', IMG, true),
      file('highlight-covers', 'Portadas de destacadas de Instagram', 'Instagram highlight covers', IMG, true),
    ],
  },
  {
    id: 'photos',
    title: { es: 'Fotos y video', en: 'Photos and video' },
    intro: {
      es: 'Fotos reales del negocio, del equipo y del local, y los videos. Solo material propio o con licencia.',
      en: 'Real photos of the business, the team and the premises, and the videos. Only own or licensed material.',
    },
    slots: [
      file('photos', 'Fotos del negocio', 'Business photos', IMG, true),
      file('photo-storefront', 'Foto de la fachada', 'Storefront photo', IMG),
      file('photos-team', 'Fotos del equipo', 'Team photos', IMG, true),
      file('videos', 'Videos', 'Videos', VID, true),
      text('photo-style', 'long', 'Estilo de las fotos', 'Photo style', {
        es: 'Luz, encuadre, filtros, qué se muestra y qué no.',
        en: 'Light, framing, filters, what is shown and what is not.',
      }),
    ],
  },
  {
    id: 'codes',
    title: { es: 'Códigos QR', en: 'QR codes' },
    intro: { es: 'Para impresos, el local y las tarjetas.', en: 'For print, the premises and business cards.' },
    slots: [file('qr-reviews', 'QR para pedir reseñas', 'QR to ask for reviews'), file('qr-whatsapp', 'QR de WhatsApp', 'WhatsApp QR')],
  },
  {
    id: 'voice',
    title: { es: 'Voz y tono', en: 'Voice and tone' },
    intro: {
      es: 'Cómo habla la marca. La IA lo usa en cada texto que redacta.',
      en: 'How the brand speaks. The AI uses it in every text it drafts.',
    },
    slots: [
      text('tagline', 'text', 'Eslogan', 'Tagline'),
      text('personality', 'text', 'Personalidad (3 a 5 adjetivos)', 'Personality (3 to 5 adjectives)', { es: 'Ej.: cercana, clara, experta.', en: 'E.g. warm, clear, expert.' }),
      text('tone', 'text', 'Tono', 'Tone', { es: 'Ej.: profesional y directo, sin tecnicismos.', en: 'E.g. professional and direct, no jargon.' }),
      text('address', 'text', 'Cómo se trata al cliente', 'How customers are addressed', { es: 'Tú, usted, vos...', en: 'Formal or informal, first name...' }),
      text('emoji', 'text', 'Emojis', 'Emojis', { es: 'Cuáles, dónde y cuántos.', en: 'Which, where and how many.' }),
      text('words-use', 'long', 'Palabras que sí usamos', 'Words we use'),
      text('words-avoid', 'long', 'Palabras que no usamos', 'Words we avoid'),
      text('sample-phrases', 'long', 'Frases de ejemplo', 'Sample phrases'),
      text('hashtags', 'text', 'Hashtags de marca', 'Brand hashtags'),
    ],
  },
  {
    id: 'rules',
    title: { es: 'Reglas y preferencias', en: 'Rules and preferences' },
    intro: {
      es: 'Lo que siempre y lo que nunca, para que todos publiquen igual.',
      en: 'The always and the never, so everyone publishes the same way.',
    },
    slots: [
      text('dos', 'long', 'Siempre', 'Always'),
      text('donts', 'long', 'Nunca', 'Never'),
      text('legal-mentions', 'long', 'Menciones legales obligatorias', 'Required legal mentions'),
    ],
  },
]

/** Per slot: what it is, the rules (sizes, formats, limits) and the official pages they come from. */
export type KitSpec = { description: Text; rules: Record<Lang, string[]>; sources: string[] }
export const KIT_SPECS = specs as Record<string, KitSpec>

export const KIT_SLOTS = new Map(KIT_SECTIONS.flatMap((s) => s.slots.map((x) => [x.id, x] as const)))

export type BrandColor = { name: string; hex: string; role: string }
export const COLOR_ROLES = ['primary', 'secondary', 'accent', 'neutral', 'background', 'text'] as const

/** The palette from its stored JSON; anything malformed is dropped rather than breaking the page. */
export function parseColors(raw: string | undefined): BrandColor[] {
  try {
    const list = JSON.parse(raw ?? '[]') as unknown
    if (!Array.isArray(list)) return []
    return list.filter((c): c is BrandColor => typeof c?.hex === 'string' && /^#[0-9a-f]{6}$/i.test(c.hex)).map((c) => ({ name: String(c.name ?? ''), hex: c.hex.toLowerCase(), role: String(c.role ?? '') }))
  } catch {
    return []
  }
}

export const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]

/** WCAG 2 contrast ratio between two #rrggbb colours (1 to 21). */
export function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const [r, g, bl] = rgbOf(hex).map((v) => {
      const c = v / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

/** The kit's text for the AI: one `Kit de marca / slot: value` line per filled text slot, colours spelled out. */
export function kitText(row: ChecklistProgress | undefined) {
  const values = row?.values ?? {}
  const lines: string[] = []
  for (const s of KIT_SECTIONS.flatMap((x) => x.slots)) {
    const v = values[s.id]?.trim()
    if (!v || s.kind === 'file') continue
    const value = s.kind === 'colors' ? parseColors(v).map((c) => `${c.name || c.role} ${c.hex}`).join(', ') : v
    if (value) lines.push(`Kit de marca / ${s.label.es}: ${value}`)
    if (s.copy) for (const [k, tv] of Object.entries(values)) if (k.startsWith(`${s.id}@`) && tv.trim()) lines.push(`Kit de marca / ${s.label.es} (${k.slice(s.id.length + 1)}): ${tv.trim()}`)
  }
  return lines.join('\n')
}

/** Filled slots out of all of them: a text slot with a value, a file slot with at least one file. */
export function kitProgress(row: ChecklistProgress | undefined, fileSlots: Set<string>) {
  const all = KIT_SECTIONS.flatMap((s) => s.slots)
  const done = all.filter((s) => (s.kind === 'file' ? fileSlots.has(s.id) : (s.kind === 'colors' ? parseColors(row?.values[s.id]).length > 0 : !!row?.values[s.id]?.trim()))).length
  return { done, total: all.length }
}
