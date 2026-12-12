// The business profile wizard and what it does to the guide: which tasks apply, in which stage they come,
// what goes first for the business's goal, and who usually does each task and how long it takes.
// Answers are stored like the brand kit, as the values of a reserved task, so the API needs nothing new.
import type { ChecklistStatus, ScanResult } from '../api/types.ts'
import { type Item, type Priority, type Section, SECTIONS } from './data.ts'

export const PROFILE_ITEM = 'perfil-negocio'

type Text = { es: string; en: string }
const L = (es: string, en: string): Text => ({ es, en })

/** Every answer is optional: a missing one ("no sé") never hides a task. */
export type Answers = {
  /** Business type (id in packs.ts BUSINESS_TYPES); picks the starter pack. */
  type?: 'food' | 'health' | 'beauty' | 'retail' | 'tourism' | 'services' | 'education' | 'other'
  site?: string
  model?: 'local' | 'showcase' | 'social' | 'hybrid' | 'online'
  sells?: 'physical' | 'digital' | 'services'
  visits?: 'come' | 'go' | 'none'
  stage?: 'zero' | 'basics' | 'established'
  goal?: 'contact' | 'visits' | 'sales' | 'found' | 'hire'
  customers?: 'b2c' | 'b2b' | 'both'
  bookings?: 'yes' | 'no'
  markets?: 'one' | 'many'
  team?: 'solo' | 'small' | 'large'
  ads?: 'no' | 'small' | 'yes'
  /** Comma list of NETWORKS ids; empty means "not answered". */
  networks?: string
}
export type Key = keyof Answers

export const NETWORKS = ['facebook', 'instagram', 'whatsapp', 'linkedin', 'tiktok', 'youtube', 'x', 'threads', 'pinterest'] as const
export type Network = (typeof NETWORKS)[number]
export const NETWORK_LABEL: Record<Network, string> = {
  facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', tiktok: 'TikTok',
  youtube: 'YouTube', x: 'X', threads: 'Threads', pinterest: 'Pinterest',
}

export type Question = {
  key: Exclude<Key, 'site' | 'networks'>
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
  return a
}

/** True once the wizard has been finished or skipped, so it does not open again by itself. */
export const profileSeen = (values: Record<string, string> | undefined) => Boolean(values?.done)

const networksOf = (a: Answers) => new Set((a.networks ?? '').split(',').filter(Boolean))
/** Networks to preselect: from the website's links, plus sensible defaults for B2B or B2C. */
export function suggestedNetworks(a: Answers, socialLinks: string[] = []): Network[] {
  const found = new Set<Network>(['whatsapp'])
  for (const u of socialLinks) {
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
  'google-perfil': (a) => (visits(a) === 'none' ? { hide: 'noInPerson' } : null),
  'apple-maps': (a) => (visits(a) === 'none' ? { hide: 'noInPerson' } : visits(a) === 'go' ? { lower: 'noPremises' } : null),
  reservas: (a) => (a.bookings === 'no' ? { hide: 'noBookings' } : null),
  linkedin: all(unless('linkedin'), (a) => (a.customers === 'b2c' ? { lower: 'b2c' } : null)),
  tiktok: all(unless('tiktok'), (a) => (a.customers === 'b2b' ? { lower: 'b2b' } : null)),
  publicidad: ifNoAds,
  seo: ifSocialSeller,
  'respuestas-ia': ifSocialSeller,
  medicion: ifSocialSeller,
}
const ITEM_RULES: Record<string, Rule> = {
  waze: (a) => (visits(a) !== undefined && visits(a) !== 'come' ? { hide: 'noPremises' } : null),
  'directorios-b2b': (a) => (a.customers === 'b2c' ? { hide: 'b2c' } : null),
  hreflang: (a) => (a.markets === 'one' ? { hide: 'oneMarket' } : null),
  'merchant-center': (a) => (noStore(a) ? { hide: 'noStore' } : a.sells && a.sells !== 'physical' ? { hide: 'noPhysical' } : null),
  'meta-pixel-capi': all(unlessAny('facebook', 'instagram'), ifNoAds),
  'meta-cuenta-anuncios': unlessAny('facebook', 'instagram'),
  'linkedin-insight-campaign': unless('linkedin'),
  'tiktok-ads-manager': unless('tiktok'),
  'tiktok-pixel-events-api': all(unless('tiktok'), ifNoAds),
  'terminos-uso': (a) => (noStore(a) ? { lower: 'noStore' } : null),
  'transaccional-inventario': (a) => (noStore(a) && a.bookings === 'no' ? { lower: 'noStore' } : null),
  'transaccional-plantillas': (a) => (noStore(a) && a.bookings === 'no' ? { lower: 'noStore' } : null),
  'transaccional-envio': (a) => (noStore(a) ? { lower: 'noStore' } : null),
  'crm-asignacion': (a) => (a.team === 'solo' ? { hide: 'solo' } : null),
  'mensajes-bandeja': (a) => (a.team === 'solo' ? { lower: 'solo' } : null),
  'operacion-aprobacion': (a) => (a.team === 'solo' ? { lower: 'solo' } : null),
  'linkedin-perfiles-equipo': (a) => (a.team === 'solo' ? { lower: 'solo' } : null),
  'reservas-google': (a) => (visits(a) === 'none' ? { hide: 'noInPerson' } : null),
  // Facebook, Instagram and WhatsApp live in one Meta section; each part follows its own network.
  'meta-portfolio': unlessAny('facebook', 'instagram', 'whatsapp'),
  'meta-verificacion-negocio': unlessAny('facebook', 'instagram', 'whatsapp'),
  'meta-socios-agencia': unlessAny('facebook', 'instagram', 'whatsapp'),
  'meta-dominio': unlessAny('facebook', 'instagram'),
  'meta-one-verificado': unlessAny('facebook', 'instagram'),
  'meta-instagram-vinculo': unless('instagram'),
  'youtube-canal': unless('youtube'),
  'otras-x': unless('x'),
  'otras-threads': unless('threads'),
  'otras-pinterest': unless('pinterest'),
  'mensajes-meta-automaticos': unlessAny('facebook', 'instagram'),
}
for (const id of ['meta-facebook-pagina', 'meta-facebook-informacion', 'meta-facebook-imagenes', 'meta-facebook-accesos']) ITEM_RULES[id] = unless('facebook')
for (const id of ['meta-instagram-profesional', 'meta-instagram-perfil', 'meta-instagram-destacadas']) ITEM_RULES[id] = unless('instagram')
for (const id of ['meta-whatsapp-eleccion', 'meta-whatsapp-perfil', 'meta-whatsapp-mensajes', 'meta-whatsapp-enlaces']) ITEM_RULES[id] = unless('whatsapp')
/** Never hidden or lowered, whatever the answers: they protect the business. */
const ALWAYS = new Set(['dos-administradores', 'verificacion-dos-pasos', 'gestor-contrasenas', 'politica-privacidad'])

// ---------- Stages ----------

/** Stage 1: the minimum to exist online. */
const STAGE_1 = new Set([
  'identidad-legal', 'nap-canonico', 'descripcion-base', 'categorias-servicios-horarios', 'logo-variantes',
  'estrategia-cuentas', 'dos-administradores', 'verificacion-dos-pasos', 'gestor-contrasenas',
  'dominio-propio', 'correo-dominio', 'spf', 'dkim', 'dmarc', 'politica-privacidad',
  'hosting-https', 'diseno-movil', 'canales-contacto', 'search-console',
  'google-cuenta', 'google-business-profile', 'gbp-datos-principales', 'ficha-maestra-nap', 'resenas-proceso',
  'meta-portfolio', 'meta-facebook-pagina', 'meta-instagram-profesional', 'meta-whatsapp-eleccion', 'meta-whatsapp-perfil',
  'linkedin-pagina', 'tiktok-cuenta-empresa', 'otras-reservar-usuario', 'mensajes-faq',
])
/** With some presence already: first claim and check what exists. */
const AUDIT_FIRST = new Set(['inventario-accesos', 'auditoria-nap', 'ficha-maestra-nap', 'operacion-auditoria-accesos', 'gbp-accesos-suspension', 'meta-facebook-accesos'])
const STAGE_3_SECTIONS = new Set(['publicidad', 'email-marketing', 'correos-automaticos', 'crm', 'mensajeria-automatica', 'seguimiento', 'conectores'])
const STAGE_3 = new Set([
  'ia-menciones', 'ia-monitoreo', 'apple-calificaciones', 'meta-one-verificado', 'linkedin-showcase', 'microsoft-clarity',
  'gtm-contenedor', 'oficial-proteccion-datos', 'revision-legal-periodica', 'consent-mode-v2', 'tiktok-business-center',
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
  contact: ['canales-contacto', 'meta-whatsapp-perfil', 'meta-whatsapp-mensajes', 'gbp-datos-principales', 'mensajes-faq', 'operacion-respuesta', 'crm-captura'],
  visits: ['google-business-profile', 'gbp-datos-principales', 'gbp-fotos-video', 'gbp-resenas', 'resenas-proceso', 'apple-business', 'waze'],
  sales: ['ga4-eventos-clave', 'merchant-center', 'meta-pixel-capi', 'transaccional-plantillas', 'email-formulario', 'email-bienvenida'],
  found: ['titulos-meta', 'search-console', 'google-business-profile', 'ia-contenido-respuestas', 'datos-estructurados-negocio', 'palabras-clave'],
  hire: ['linkedin-pagina', 'linkedin-informacion', 'linkedin-perfiles-equipo', 'descripcion-base', 'meta-instagram-perfil'],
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
  negocio: { who: 'you', time: T30 }, accesos: { who: 'you', time: T30 }, dominio: { who: 'dev', time: T30 }, correo: { who: 'dev', time: T15 },
  legal: { who: 'pro', time: T1H }, sitio: { who: 'dev', time: THALF }, seo: { who: 'dev', time: T1H }, 'respuestas-ia': { who: 'dev', time: T30 },
  medicion: { who: 'dev', time: T1H }, 'google-perfil': { who: 'you', time: T30 }, 'apple-maps': { who: 'you', time: T30 }, directorios: { who: 'you', time: T30 },
  meta: { who: 'you', time: T30 }, linkedin: { who: 'you', time: T30 }, tiktok: { who: 'you', time: T15 }, 'otras-redes': { who: 'you', time: T15 },
  publicidad: { who: 'pro', time: T1H }, operacion: { who: 'you', time: T1H }, 'email-marketing': { who: 'you', time: T1H },
  'correos-automaticos': { who: 'dev', time: T1H }, crm: { who: 'you', time: T1H }, 'mensajeria-automatica': { who: 'you', time: T30 },
  reservas: { who: 'you', time: T30 }, seguimiento: { who: 'you', time: T30 }, conectores: { who: 'dev', time: T1H },
}
const ITEM_EFFORT: Record<string, Effort> = {
  'dominio-propio': { who: 'you', time: T15 }, 'correo-dominio': { who: 'dev', time: T1H },
  'arquitectura-paginas': { who: 'you', time: T1H }, 'canales-contacto': { who: 'dev', time: T30 }, 'hosting-https': { who: 'dev', time: T30 },
  'palabras-clave': { who: 'you', time: T1H }, 'plan-contenidos': { who: 'you', time: T1H }, 'robots-txt': { who: 'dev', time: T15 },
  'ia-contenido-respuestas': { who: 'you', time: THALF }, 'ia-menciones': { who: 'you', time: T1H }, 'ia-monitoreo': { who: 'you', time: TMONTH },
  'meta-pixel-capi': { who: 'dev', time: T1H }, 'tiktok-pixel-events-api': { who: 'dev', time: T1H }, 'linkedin-insight-campaign': { who: 'dev', time: T1H },
  'merchant-center': { who: 'dev', time: THALF }, 'email-dominio-envio': { who: 'dev', time: T30 }, 'crm-captura': { who: 'dev', time: T1H },
  'operacion-reporte-mensual': { who: 'you', time: TMONTH }, 'resenas-monitoreo': { who: 'you', time: TMONTH },
  'meta-dominio': { who: 'dev', time: T15 }, 'datos-estructurados-negocio': { who: 'dev', time: T1H },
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
  if (a.site) lines.push(`Sitio: ${a.site}`)
  return lines.length ? `Perfil del negocio:\n${lines.join('\n')}` : ''
}
