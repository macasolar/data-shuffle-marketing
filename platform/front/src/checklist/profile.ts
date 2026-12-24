// The business profile wizard and what it does to the guide: which tasks apply, in which stage they come,
// what goes first for the business's goal, and who usually does each task and how long it takes.
// Answers are stored like the brand kit, as the values of a reserved task, so the API needs nothing new.
import type { ChecklistStatus, ScanResult } from '../api/types.ts'
import { type Item, type Priority, type Section, SECTIONS } from './data.ts'

export const PROFILE_ITEM = 'business-profile'

type Text = { es: string; en: string }
const L = (es: string, en: string): Text => ({ es, en })

/** Every answer is optional: a missing one ("no sé") never hides a task. */
export type Answers = {
  /** Business type (id in packs.ts BUSINESS_TYPES); picks the starter pack. */
  type?: 'food' | 'health' | 'beauty' | 'retail' | 'tourism' | 'services' | 'software' | 'education' | 'other'
  site?: string
  model?: 'local' | 'showcase' | 'social' | 'hybrid' | 'online'
  sells?: 'physical' | 'digital' | 'services'
  visits?: 'come' | 'go' | 'none'
  stage?: 'zero' | 'basics' | 'established'
  goal?: 'contact' | 'visits' | 'sales' | 'found' | 'hire' | 'trust'
  customers?: 'b2c' | 'b2b' | 'both'
  bookings?: 'yes' | 'no'
  markets?: 'one' | 'many'
  team?: 'solo' | 'small' | 'large'
  ads?: 'no' | 'small' | 'yes'
  /** Comma list of NETWORKS ids; empty means "not answered". */
  networks?: string
  /** The language the business writes its copy in (the main text of every field). */
  language?: 'es' | 'en' | 'pt' | 'fr' | 'other'
  /** Comma list of LANGUAGES ids: the other languages the copy is also written in. */
  languages?: string
}
export type Key = keyof Answers

export const NETWORKS = ['facebook', 'instagram', 'whatsapp', 'linkedin', 'tiktok', 'youtube', 'x', 'threads', 'pinterest'] as const
export type Network = (typeof NETWORKS)[number]
export const NETWORK_LABEL: Record<Network, string> = {
  facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', tiktok: 'TikTok',
  youtube: 'YouTube', x: 'X', threads: 'Threads', pinterest: 'Pinterest',
}

/** Languages offered as "other languages" (ids are ISO 639-1; same list in back profile-rules.ts). */
export const LANGUAGES = ['es', 'en', 'pt', 'fr', 'de', 'it'] as const
export const LANGUAGE_NAME: Record<string, { es: string; en: string }> = {
  es: { es: 'Español', en: 'Spanish' }, en: { es: 'Inglés', en: 'English' }, pt: { es: 'Portugués', en: 'Portuguese' },
  fr: { es: 'Francés', en: 'French' }, de: { es: 'Alemán', en: 'German' }, it: { es: 'Italiano', en: 'Italian' },
}
/** The other languages the business writes copy in, valid ids only, never the main one. */
export function otherLanguages(values: Record<string, string> | undefined): string[] {
  return (values?.languages ?? '').split(',').filter((l) => (LANGUAGES as readonly string[]).includes(l) && l !== values?.language)
}

export type Question = {
  key: Exclude<Key, 'site' | 'networks' | 'languages'>
  title: Text
  help?: Text
  options: { value: string; label: Text; example?: Text }[]
  /** Asked only when this holds. */
  when?: (a: Answers) => boolean
}

export const QUESTIONS: Question[] = [
  {
    key: 'type',
    title: L('¿Qué tipo de negocio tienes?', 'What kind of business do you have?'),
    options: [
      { value: 'food', label: L('Restaurante o comida', 'Restaurant or food') },
      { value: 'health', label: L('Salud (clínica, consultorio)', 'Health (clinic, practice)') },
      { value: 'beauty', label: L('Belleza y bienestar', 'Beauty and wellness') },
      { value: 'retail', label: L('Tienda o comercio', 'Shop or retail') },
      { value: 'tourism', label: L('Turismo y hospedaje', 'Tourism and lodging') },
      { value: 'services', label: L('Servicios profesionales', 'Professional services') },
      { value: 'software', label: L('Software, app o plataforma en línea', 'Software, app or online platform') },
      { value: 'education', label: L('Educación', 'Education') },
      { value: 'other', label: L('Otro', 'Other') },
    ],
  },
  {
    key: 'model',
    title: L('¿Qué papel tiene internet en tu negocio?', 'What role does the internet play in your business?'),
    options: [
      { value: 'local', label: L('Vendemos en persona; internet es para que nos encuentren', 'We sell in person; online is to be found'), example: L('Restaurante, clínica, taller, tienda con mostrador', 'Restaurant, clinic, workshop, shop with a counter') },
      { value: 'showcase', label: L('La web es la vitrina; cerramos por teléfono, WhatsApp o reunión', 'The website is our showcase; we close by phone, WhatsApp or meetings'), example: L('Consultora, agencia, abogado, constructora', 'Consultancy, agency, lawyer, construction company') },
      { value: 'social', label: L('Vendemos por redes y WhatsApp, sin tienda en la web', 'We sell through social media and WhatsApp, with no web store'), example: L('Tienda de Instagram, comida casera, venta por catálogo', 'Instagram shop, home-made food, catalogue sales') },
      { value: 'hybrid', label: L('Vendemos en línea con carrito, y también en persona', 'We sell online with checkout, and in person too'), example: L('Tienda con tienda en línea, restaurante con pedidos', 'Shop with an online store, restaurant with ordering') },
      { value: 'online', label: L('Somos 100% en línea', 'We are 100% online'), example: L('E-commerce sin local, SaaS, cursos, productos digitales', 'E-commerce with no shop, SaaS, courses, digital products') },
    ],
  },
  {
    key: 'sells',
    title: L('¿Qué vendes en línea?', 'What do you sell online?'),
    when: (a) => a.model === 'hybrid' || a.model === 'online',
    options: [
      { value: 'physical', label: L('Productos físicos con envío o retiro', 'Physical products, shipped or picked up') },
      { value: 'digital', label: L('Productos digitales o suscripciones', 'Digital products or subscriptions') },
      { value: 'services', label: L('Servicios que se reservan y pagan en línea', 'Services booked and paid online') },
    ],
  },
  {
    key: 'visits',
    title: L('¿Cómo atiendes en persona?', 'How do you serve customers in person?'),
    when: (a) => a.model !== 'online',
    options: [
      { value: 'come', label: L('Los clientes vienen a mi local u oficina', 'Customers come to my place') },
      { value: 'go', label: L('Yo voy a ellos o entrego (zona de servicio)', 'I go to them or deliver (service area)') },
      { value: 'none', label: L('No atendemos en persona', 'We do not meet customers in person') },
    ],
  },
  {
    key: 'stage',
    title: L('¿Qué tan avanzado estás en internet?', 'How far along are you online?'),
    help: L('No oculta nada: ordena la guía por etapas.', 'It hides nothing: it orders the guide in stages.'),
    options: [
      { value: 'zero', label: L('Empiezo de cero', 'Starting from zero'), example: L('Sin web ni perfiles, o no sé qué hay', 'No website or profiles, or I do not know what exists') },
      { value: 'basics', label: L('Tengo lo básico', 'I have the basics'), example: L('Web y algunos perfiles, nunca revisados', 'A website and some profiles, never reviewed') },
      { value: 'established', label: L('Estamos establecidos', 'We are established'), example: L('Web, redes activas y tal vez anuncios', 'Website, active social media and maybe ads') },
    ],
  },
  {
    key: 'goal',
    title: L('¿Qué quieres conseguir primero?', 'What do you want most right now?'),
    help: L('Pone primero las tareas que más ayudan a eso.', 'It puts first the tasks that help most with that.'),
    options: [
      { value: 'contact', label: L('Más llamadas y mensajes', 'More calls and messages') },
      { value: 'visits', label: L('Más visitas al local', 'More visits to the shop') },
      { value: 'sales', label: L('Más ventas en línea', 'More online sales') },
      { value: 'found', label: L('Que me encuentren por mi servicio', 'Be found for my service') },
      { value: 'hire', label: L('Contratar personal', 'Hire staff') },
      { value: 'trust', label: L('Que confíen en mí y me conozcan', 'Be known and trusted') },
    ],
  },
  {
    key: 'customers',
    title: L('¿Quiénes son tus clientes?', 'Who are your customers?'),
    options: [
      { value: 'b2c', label: L('Personas', 'People') },
      { value: 'b2b', label: L('Empresas', 'Companies') },
      { value: 'both', label: L('Ambos', 'Both') },
    ],
  },
  {
    key: 'bookings',
    title: L('¿Tus clientes reservan citas o turnos?', 'Do customers book appointments?'),
    options: [
      { value: 'yes', label: L('Sí', 'Yes') },
      { value: 'no', label: L('No', 'No') },
    ],
  },
  {
    key: 'markets',
    title: L('¿En cuántos idiomas o países vendes?', 'In how many languages or countries do you sell?'),
    options: [
      { value: 'one', label: L('Uno', 'One') },
      { value: 'many', label: L('Varios', 'Several') },
    ],
  },
  {
    key: 'language',
    title: L('¿En qué idioma escribes los textos de tu negocio?', 'What language do you write your business copy in?'),
    help: L('Es el idioma principal; los otros idiomas se eligen al final.', 'This is the main language; other languages are chosen at the end.'),
    options: [
      { value: 'es', label: L('Español', 'Spanish') },
      { value: 'en', label: L('Inglés', 'English') },
      { value: 'pt', label: L('Portugués', 'Portuguese') },
      { value: 'fr', label: L('Francés', 'French') },
      { value: 'other', label: L('Otro', 'Other') },
    ],
  },
  {
    key: 'team',
    title: L('¿Cuántas personas se ocupan de esto?', 'How many people work on this?'),
    options: [
      { value: 'solo', label: L('Solo yo', 'Just me') },
      { value: 'small', label: L('De 2 a 10', '2 to 10') },
      { value: 'large', label: L('Más de 10', 'More than 10') },
    ],
  },
  {
    key: 'ads',
    title: L('¿Vas a pagar publicidad?', 'Will you run paid ads?'),
    options: [
      { value: 'no', label: L('No por ahora', 'Not for now') },
      { value: 'small', label: L('Con poco presupuesto', 'With a small budget') },
      { value: 'yes', label: L('Sí, de forma regular', 'Yes, regularly') },
    ],
  },
]

export function parseAnswers(values: Record<string, string> | undefined): Answers {
  const a: Answers = {}
  for (const q of QUESTIONS) {
    const v = values?.[q.key]
    if (v && q.options.some((o) => o.value === v)) (a as Record<string, string>)[q.key] = v
  }
  if (values?.site) a.site = values.site
  if (values?.networks) a.networks = values.networks
  if (values?.languages) a.languages = values.languages
  return a
}

/** True once the wizard has been finished or skipped, so it does not open again by itself. */
export const profileSeen = (values: Record<string, string> | undefined) => Boolean(values?.done)

const networksOf = (a: Answers) => new Set((a.networks ?? '').split(',').filter(Boolean))
/** Networks to preselect: from the website's links, plus sensible defaults for B2B or B2C. */
export function suggestedNetworks(a: Answers, socialLinks: string[] = []): Network[] {
  const found = new Set<Network>()
  // WhatsApp suits businesses that serve people in person or by chat, not online-only or B2B-only ones.
  if (a.model !== 'online' && a.customers !== 'b2b') found.add('whatsapp')
  for (const u of socialLinks) {
    if (/wa\.me|whatsapp\.com/i.test(u)) found.add('whatsapp')
    for (const n of NETWORKS) if (u.toLowerCase().includes(n === 'x' ? 'x.com' : `${n}.com`)) found.add(n)
    if (/twitter\.com/i.test(u)) found.add('x')
  }
  if (a.customers !== 'b2b') found.add('instagram').add('facebook')
  if (a.customers !== 'b2c') found.add('linkedin')
  return NETWORKS.filter((n) => found.has(n))
}

// ---------- Rules ----------

export type WhyKey =
  | 'noInPerson' | 'noPremises' | 'noStore' | 'noPhysical' | 'noBookings' | 'oneMarket' | 'solo'
  | 'b2b' | 'b2c' | 'noAds' | 'socialSeller' | 'network'
export const WHY: Record<WhyKey, Text> = {
  noInPerson: L('no atiendes en persona', 'you do not serve customers in person'),
  noPremises: L('los clientes no van a tu local', 'customers do not come to your place'),
  noStore: L('no vendes con carrito en tu web', 'you do not sell with checkout on your website'),
  noPhysical: L('no vendes productos físicos en línea', 'you do not sell physical products online'),
  noBookings: L('no trabajas con reservas', 'you do not take bookings'),
  oneMarket: L('vendes en un solo idioma o país', 'you sell in one language or country'),
  solo: L('lo llevas tú solo', 'you run it alone'),
  b2b: L('tus clientes son empresas', 'your customers are companies'),
  b2c: L('tus clientes son personas', 'your customers are people'),
  noAds: L('no vas a pagar publicidad por ahora', 'you will not run ads for now'),
  socialSeller: L('vendes por redes, la web es secundaria', 'you sell through social media; the website is secondary'),
  network: L('no elegiste esa red', 'you did not choose that network'),
}

type Rule = (a: Answers, nets: Set<string>) => { hide?: WhyKey; lower?: WhyKey } | null
const noStore = (a: Answers) => a.model === 'local' || a.model === 'showcase' || a.model === 'social'
/** Online-only businesses are asked no in-person question: they are "none". */
const visits = (a: Answers) => (a.model === 'online' ? 'none' : a.visits)
const unless = (net: Network): Rule => (_a, nets) => (nets.size && !nets.has(net) ? { hide: 'network' } : null)
const unlessAny = (...ns: Network[]): Rule => (_a, nets) => (nets.size && !ns.some((n) => nets.has(n)) ? { hide: 'network' } : null)
const all = (...rules: Rule[]): Rule => (a, nets) => {
  for (const r of rules) {
    const v = r(a, nets)
    if (v?.hide) return v
  }
  for (const r of rules) {
    const v = r(a, nets)
    if (v) return v
  }
  return null
}
const ifNoAds: Rule = (a) => (a.ads === 'no' ? { lower: 'noAds' } : null)
const ifSocialSeller: Rule = (a) => (a.model === 'social' ? { lower: 'socialSeller' } : null)

/** By section id first, then by task id (a task rule is checked together with its section's). */
const SECTION_RULES: Record<string, Rule> = {
  'google-profile': (a) => (visits(a) === 'none' ? { hide: 'noInPerson' } : null),
  whatsapp: unless('whatsapp'),
  'apple-maps': (a) => (visits(a) === 'none' ? { hide: 'noInPerson' } : visits(a) === 'go' ? { lower: 'noPremises' } : null),
  bookings: (a) => (a.bookings === 'no' ? { hide: 'noBookings' } : null),
  linkedin: all(unless('linkedin'), (a) => (a.customers === 'b2c' ? { lower: 'b2c' } : null)),
  tiktok: all(unless('tiktok'), (a) => (a.customers === 'b2b' ? { lower: 'b2b' } : null)),
  advertising: ifNoAds,
  seo: ifSocialSeller,
  'ai-answers': ifSocialSeller,
  measurement: ifSocialSeller,
}
const ITEM_RULES: Record<string, Rule> = {
  'bing-places': (a) => (visits(a) === 'none' ? { hide: 'noInPerson' } : null),
  'yellow-pages-pa': (a) => (visits(a) === 'none' ? { hide: 'noInPerson' } : null),
  'chambers-guilds': (a) => (visits(a) === 'none' ? { lower: 'noInPerson' } : null),
  waze: (a) => (visits(a) !== undefined && visits(a) !== 'come' ? { hide: 'noPremises' } : null),
  'b2b-directories': (a) => (a.customers === 'b2c' ? { hide: 'b2c' } : null),
  hreflang: (a) => (a.markets === 'one' ? { hide: 'oneMarket' } : null),
  'merchant-center': (a) => (noStore(a) ? { hide: 'noStore' } : a.sells && a.sells !== 'physical' ? { hide: 'noPhysical' } : null),
  'meta-pixel-capi': all(unlessAny('facebook', 'instagram'), ifNoAds),
  'meta-ad-account': unlessAny('facebook', 'instagram'),
  'linkedin-insight-campaign': unless('linkedin'),
  'tiktok-ads-manager': unless('tiktok'),
  'tiktok-pixel-events-api': all(unless('tiktok'), ifNoAds),
  'terms-of-use': (a) => (noStore(a) ? { lower: 'noStore' } : null),
  'transactional-inventory': (a) => (noStore(a) && a.bookings === 'no' ? { lower: 'noStore' } : null),
  'transactional-templates': (a) => (noStore(a) && a.bookings === 'no' ? { lower: 'noStore' } : null),
  'transactional-sending': (a) => (noStore(a) ? { lower: 'noStore' } : null),
  'crm-assignment': (a) => (a.team === 'solo' ? { hide: 'solo' } : null),
  'messages-inbox': (a) => (a.team === 'solo' ? { lower: 'solo' } : null),
  'operations-approval': (a) => (a.team === 'solo' ? { lower: 'solo' } : null),
  'linkedin-team-profiles': (a) => (a.team === 'solo' ? { lower: 'solo' } : null),
  'bookings-google': (a) => (visits(a) === 'none' ? { hide: 'noInPerson' } : null),
  // Facebook, Instagram and WhatsApp live in one Meta section; each part follows its own network.
  'meta-portfolio': unlessAny('facebook', 'instagram', 'whatsapp'),
  'meta-business-verification': unlessAny('facebook', 'instagram', 'whatsapp'),
  'meta-agency-partners': all(unlessAny('facebook', 'instagram', 'whatsapp'), (a) => (a.team === 'solo' ? { lower: 'solo' } : null)),
  'meta-domain': unlessAny('facebook', 'instagram'),
  'meta-one-verified': unlessAny('facebook', 'instagram'),
  'meta-instagram-link': unless('instagram'),
  'youtube-channel': unless('youtube'),
  'other-x': unless('x'),
  'other-threads': unless('threads'),
  'other-pinterest': unless('pinterest'),
  'messages-meta-automatic': unlessAny('facebook', 'instagram'),
}
for (const id of ['meta-facebook-page', 'meta-facebook-info', 'meta-facebook-images', 'meta-facebook-access']) ITEM_RULES[id] = unless('facebook')
for (const id of ['meta-instagram-professional', 'meta-instagram-profile', 'meta-instagram-highlights']) ITEM_RULES[id] = unless('instagram')
/** Never hidden or lowered, whatever the answers: they protect the business. */
const ALWAYS = new Set(['two-admins', 'two-step-verification', 'password-manager', 'privacy-policy'])

// ---------- Stages ----------

/** Stage 1: the minimum to exist online. */
const STAGE_1 = new Set([
  'choose-name', 'legal-identity', 'business-nap', 'base-description', 'categories-services-hours', 'logo-brief', 'logo-variants',
  'accounts-strategy', 'two-admins', 'two-step-verification', 'password-manager',
  'own-domain', 'domain-email', 'spf', 'dkim', 'dmarc', 'privacy-policy',
  'hosting-https', 'mobile-design', 'contact-channels', 'search-console',
  'google-account', 'google-business-profile', 'gbp-main-details', 'master-nap-sheet', 'reviews-process',
  'meta-portfolio', 'meta-facebook-page', 'meta-instagram-professional', 'meta-whatsapp-choice', 'meta-whatsapp-profile',
  'linkedin-page', 'tiktok-business-account', 'other-reserve-handle', 'messages-faq',
])
/** With some presence already: first claim and check what exists. */
const AUDIT_FIRST = new Set(['access-inventory', 'nap-audit', 'master-nap-sheet', 'access-audit', 'gbp-access-suspension', 'meta-facebook-access'])
const STAGE_3_SECTIONS = new Set(['advertising', 'email-marketing', 'automatic-emails', 'crm', 'automatic-messaging', 'follow-up', 'connectors'])
const STAGE_3 = new Set([
  'ai-mentions', 'ai-monitoring', 'apple-ratings', 'meta-one-verified', 'linkedin-showcase', 'microsoft-clarity',
  'gtm-container', 'data-protection-officer', 'periodic-legal-review', 'consent-mode-v2', 'tiktok-business-center',
])
export type Stage = 1 | 2 | 3

function stageOf(a: Answers, sectionId: string, id: string): Stage {
  if (a.stage === 'established') return 1 // everything is open; the goal decides the order
  if (a.stage === 'basics' && AUDIT_FIRST.has(id)) return 1
  if (STAGE_1.has(id)) return 1
  if (STAGE_3.has(id) || STAGE_3_SECTIONS.has(sectionId)) return 3
  return 2
}

// ---------- Goal ----------

const GOAL_FIRST: Record<NonNullable<Answers['goal']>, string[]> = {
  contact: ['contact-channels', 'meta-whatsapp-profile', 'meta-whatsapp-messages', 'gbp-main-details', 'messages-faq', 'operations-response', 'crm-capture'],
  visits: ['google-business-profile', 'gbp-main-details', 'gbp-photos-video', 'gbp-reviews', 'reviews-process', 'apple-business', 'waze'],
  sales: ['ga4-key-events', 'merchant-center', 'meta-pixel-capi', 'transactional-templates', 'email-form', 'email-welcome'],
  found: ['titles-meta', 'search-console', 'google-business-profile', 'ai-answer-content', 'business-structured-data', 'keywords'],
  hire: ['linkedin-page', 'linkedin-info', 'linkedin-team-profiles', 'base-description', 'meta-instagram-profile'],
  trust: ['reviews-process', 'gbp-reviews', 'base-description', 'reviews-reply-policy', 'follow-up-ask-review', 'linkedin-page', 'legal-identity'],
}

// ---------- Who does it, and how long ----------

export type Who = 'you' | 'dev' | 'pro'
export type Effort = { who: Who; time: Text }
const T15 = L('15 min', '15 min')
const T30 = L('30 min', '30 min')
const T1H = L('1 h', '1 h')
const THALF = L('medio día', 'half a day')
const TMONTH = L('cada mes', 'monthly')
const SECTION_EFFORT: Record<string, Effort> = {
  business: { who: 'you', time: T30 }, access: { who: 'you', time: T30 }, domain: { who: 'dev', time: T30 }, email: { who: 'dev', time: T15 },
  legal: { who: 'pro', time: T1H }, site: { who: 'dev', time: THALF }, seo: { who: 'dev', time: T1H }, 'ai-answers': { who: 'dev', time: T30 },
  measurement: { who: 'dev', time: T1H }, 'google-profile': { who: 'you', time: T30 }, 'apple-maps': { who: 'you', time: T30 }, directories: { who: 'you', time: T30 },
  meta: { who: 'you', time: T30 }, whatsapp: { who: 'you', time: T30 }, linkedin: { who: 'you', time: T30 }, tiktok: { who: 'you', time: T15 }, 'other-networks': { who: 'you', time: T15 },
  advertising: { who: 'pro', time: T1H }, operations: { who: 'you', time: T1H }, 'email-marketing': { who: 'you', time: T1H },
  'automatic-emails': { who: 'dev', time: T1H }, crm: { who: 'you', time: T1H }, 'automatic-messaging': { who: 'you', time: T30 },
  bookings: { who: 'you', time: T30 }, 'follow-up': { who: 'you', time: T30 }, connectors: { who: 'dev', time: T1H },
}
const ITEM_EFFORT: Record<string, Effort> = {
  'own-domain': { who: 'you', time: T15 }, 'domain-email': { who: 'dev', time: T1H },
  'page-architecture': { who: 'you', time: T1H }, 'contact-channels': { who: 'dev', time: T30 }, 'hosting-https': { who: 'dev', time: T30 },
  'keywords': { who: 'you', time: T1H }, 'content-plan': { who: 'you', time: T1H }, 'robots-txt': { who: 'dev', time: T15 },
  'ai-answer-content': { who: 'you', time: THALF }, 'ai-mentions': { who: 'you', time: T1H }, 'ai-monitoring': { who: 'you', time: TMONTH },
  'meta-pixel-capi': { who: 'dev', time: T1H }, 'tiktok-pixel-events-api': { who: 'dev', time: T1H }, 'linkedin-insight-campaign': { who: 'dev', time: T1H },
  'merchant-center': { who: 'dev', time: THALF }, 'email-sending-domain': { who: 'dev', time: T30 }, 'crm-capture': { who: 'dev', time: T1H },
  'operations-monthly-report': { who: 'you', time: TMONTH }, 'reviews-monitoring': { who: 'you', time: TMONTH },
  'meta-domain': { who: 'dev', time: T15 }, 'business-structured-data': { who: 'dev', time: T1H },
}
export const effortOf = (sectionId: string, id: string): Effort => ITEM_EFFORT[id] ?? SECTION_EFFORT[sectionId] ?? { who: 'you', time: T30 }

// ---------- Putting it together ----------

export type Verdict = { level: 'applies' | 'lower' | 'hidden'; why?: WhyKey; stage: Stage }

export function verdictOf(a: Answers, section: Pick<Section, 'id'>, item: Pick<Item, 'id'>): Verdict {
  const stage = stageOf(a, section.id, item.id)
  if (ALWAYS.has(item.id)) return { level: 'applies', stage }
  const nets = networksOf(a)
  const v = all(...[ITEM_RULES[item.id], SECTION_RULES[section.id]].filter((r): r is Rule => !!r))(a, nets)
  if (v?.hide) return { level: 'hidden', why: v.hide, stage }
  if (v?.lower) return { level: 'lower', why: v.lower, stage }
  return { level: 'applies', stage }
}

/** The ids forced back in by hand ("Sí aplica"), stored as a comma list in the profile. */
export const forcedOf = (values: Record<string, string> | undefined) => new Set((values?.force ?? '').split(',').filter(Boolean))

const DOWN: Record<Priority, Priority> = { essential: 'recommended', recommended: 'optional', optional: 'optional' }

/** The guide as it applies to this business: each task's verdict, and the sections with lowered priorities. */
export function fitGuide(values: Record<string, string> | undefined) {
  const answers = parseAnswers(values)
  const forced = forcedOf(values)
  const fit = new Map<string, Verdict>()
  const sections: Section[] = SECTIONS.map((s) => ({
    ...s,
    items: s.items.map((i) => {
      const v = verdictOf(answers, s, i)
      const f: Verdict = v.level === 'hidden' && forced.has(i.id) ? { level: 'applies', stage: v.stage } : v
      fit.set(i.id, f)
      return f.level === 'lower' ? { ...i, priority: DOWN[i.priority] } : i
    }),
  }))
  return { answers, forced, fit, sections }
}

/** Status as the guide counts it: a task the profile rules out is "not applicable" until it is done. */
export const effectiveStatus = (fit: Map<string, Verdict>, saved: (id: string) => ChecklistStatus | undefined) => (id: string): ChecklistStatus => {
  const s = saved(id)
  return fit.get(id)?.level === 'hidden' && s !== 'done' ? 'na' : (s ?? 'pending')
}

/** The last website scan saved in the profile, if any. */
export function scanOf(values: Record<string, string> | undefined): Omit<ScanResult, 'social'> | null {
  try {
    return values?.scan ? JSON.parse(values.scan) : null
  } catch {
    return null
  }
}

/** Order for "Empieza aquí": stage, then the goal's tasks, then essentials, then guide order. */
export function startHere<T extends { id: string; stage: Stage; essential: boolean; index: number }>(a: Answers, items: T[], n = 6): T[] {
  const goal = a.goal ? GOAL_FIRST[a.goal] : []
  const rank = (i: T) => (goal.includes(i.id) ? goal.indexOf(i.id) : 100)
  return [...items].sort((x, y) => x.stage - y.stage || rank(x) - rank(y) || Number(y.essential) - Number(x.essential) || x.index - y.index).slice(0, n)
}

/** Plain text a developer can act on: the task, what to do, the steps in detail and the links. */
export function devBrief(item: Item, lang: 'es' | 'en', company: string) {
  const steps = item.steps[lang].map((s, i) => `${i + 1}. ${s}${item.stepDetails ? `\n   ${item.stepDetails[lang][i]}` : ''}`)
  const links = [...(item.doAt ?? []), ...item.links].map((l) => `- ${l.label}: ${l.url}`)
  return [
    `${company ? `${company}: ` : ''}${item.title[lang]}`,
    '',
    item.description?.[lang] ?? item.why[lang],
    '',
    ...steps,
    ...(links.length ? ['', ...links] : []),
  ].join('\n')
}

/** One line per answer for the AI drafts, Spanish. */
export function profileText(a: Answers) {
  const lines = QUESTIONS.filter((q) => a[q.key]).map((q) => `${q.title.es} ${q.options.find((o) => o.value === a[q.key])?.label.es}`)
  if (a.networks) lines.push(`Redes: ${a.networks.split(',').map((n) => NETWORK_LABEL[n as Network] ?? n).join(', ')}`)
  const others = otherLanguages(a as Record<string, string>)
  if (others.length) lines.push(`Otros idiomas del texto: ${others.map((l) => LANGUAGE_NAME[l]!.es).join(', ')}`)
  if (a.site) lines.push(`Sitio: ${a.site}`)
  return lines.length ? `Perfil del negocio:\n${lines.join('\n')}` : ''
}
