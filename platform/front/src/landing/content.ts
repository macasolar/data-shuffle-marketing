// All landing and sign-up copy lives here (ES/EN), so the page can move to another host later.
// Links into the app go through APP_BASE: '' means same host; set an absolute URL when the landing moves.
import { SECTIONS } from '../checklist/data.ts'

export const APP_BASE = ''
export type Lang = 'es' | 'en'
export type L = Record<Lang, string>
export type LL = Record<Lang, string[]>

export const href = { signup: `${APP_BASE}/registro`, login: `${APP_BASE}/login`, panel: `${APP_BASE}/presencia` }

export const nav: { id: string; label: L }[] = [
  { id: 'como', label: { es: 'Cómo funciona', en: 'How it works' } },
  { id: 'incluye', label: { es: 'Qué incluye', en: 'What is included' } },
  { id: 'precios', label: { es: 'Precios', en: 'Pricing' } },
  { id: 'preguntas', label: { es: 'Preguntas', en: 'Questions' } },
]

export const ui = {
  soon: { es: 'Pronto', en: 'Soon' } as L,
  title: { es: 'Data-Shuffle | Tu presencia en línea, paso a paso', en: 'Data-Shuffle | Your online presence, step by step' } as L,
  login: { es: 'Entrar', en: 'Sign in' } as L,
  panel: { es: 'Ir a mi panel', en: 'Go to my dashboard' } as L,
  cta: { es: 'Empezar gratis', en: 'Start free' } as L,
  see: { es: 'Ver cómo funciona', en: 'See how it works' } as L,
  menu: { es: 'Secciones', en: 'Sections' } as L,
  example: { es: 'Ejemplo', en: 'Example' } as L,
  popular: { es: 'Más popular', en: 'Most popular' } as L,
  perMonth: { es: '/mes', en: '/month' } as L,
}

export const hero = {
  h1: { es: 'Que te encuentren y te elijan en internet', en: 'Get found and chosen online' } as L,
  sub: {
    es: 'Te decimos exactamente qué hacer para que tu negocio aparezca, se vea confiable y reciba clientes. Y todo lo de tu negocio queda en un solo lugar, listo para tus perfiles, tu web y tu asistente de IA.',
    en: 'We tell you exactly what to do so your business shows up, looks trustworthy and gets customers. And everything about your business stays in one place, ready for your profiles, your website and your AI assistant.',
  } as L,
  mockTitle: { es: 'Tu plan', en: 'Your plan' } as L,
  mockStages: { es: ['Base', 'Mapas', 'Sitio'], en: ['Base', 'Maps', 'Website'] } as LL,
  mockNext: {
    es: ['Reclamar tu ficha en Google', 'Activar HTTPS en el sitio', 'Configurar el correo para que no caiga en spam'],
    en: ['Claim your Google listing', 'Turn on HTTPS on your site', 'Set up email so it does not land in spam'],
  } as LL,
  mockProgress: { es: 'Progreso', en: 'Progress' } as L,
  mockNextLabel: { es: 'Lo siguiente', en: 'Up next' } as L,
}

export const problems = {
  title: { es: 'Si te suena familiar', en: 'If this sounds familiar' } as L,
  items: [
    { t: { es: 'No sales en el mapa', en: 'You are not on the map' } as L, d: { es: 'Buscan tu tipo de negocio cerca de ellos y aparece tu competencia, no tú.', en: 'People search for your kind of business nearby and your competitors show up, not you.' } as L },
    { t: { es: 'Tus correos caen en spam', en: 'Your emails land in spam' } as L, d: { es: 'Mandas una cotización y el cliente nunca la ve. Casi siempre es una configuración que falta.', en: 'You send a quote and the customer never sees it. It is usually a missing setting.' } as L },
    { t: { es: 'No sabes por dónde empezar', en: 'You do not know where to start' } as L, d: { es: 'Hay cientos de consejos y ninguno es para tu negocio. Terminas sin hacer nada.', en: 'There are hundreds of tips and none is for your business. You end up doing nothing.' } as L },
  ],
}

const TASKS = SECTIONS.reduce((n, s) => n + s.items.length, 0)
const SECTION_COUNT = SECTIONS.length

export const how = {
  title: { es: 'Cómo funciona', en: 'How it works' } as L,
  steps: [
    { t: { es: 'Pones tu sitio web', en: 'Enter your website' } as L, d: { es: 'Leemos la página de inicio y las más relevantes, sin IA. Encontramos redes, teléfonos, WhatsApp y correo, y hacemos revisiones técnicas rápidas (HTTPS, velocidad).', en: 'We read the home page and the most relevant ones, no AI. We find social profiles, phones, WhatsApp and email, and run quick technical checks (HTTPS, speed).' } as L },
    { t: { es: 'Cuentas de tu negocio', en: 'Tell us about your business' } as L, d: { es: 'Contestas pocas preguntas (qué vendes, a quién y qué quieres lograr) y subes texto o documentos en PDF, Word o PowerPoint.', en: 'Answer a few questions (what you sell, to whom, your goal) and add text or documents in PDF, Word or PowerPoint.' } as L },
    { t: { es: 'La IA arma tu plan', en: 'AI builds your plan' } as L, d: { es: 'Prioridad, etapas y las tareas que importan para tu negocio, con el porqué y los datos que faltan.', en: 'Priority, stages and the tasks that matter for your business, with the why and the data that is missing.' } as L },
    { t: { es: 'Lo haces a tu ritmo', en: 'Do it at your pace' } as L, d: { es: 'Lo haces tú, se lo pasas a tu desarrollador con una ficha lista, o, en los planes pagos, usas "Hazlo con IA".', en: 'Do it yourself, hand your developer a ready brief, or, on paid plans, use "Do it with AI".' } as L },
  ],
}

export const covers = {
  title: { es: 'Qué incluye', en: 'What is included' } as L,
  sub: { es: `Una guía de ${TASKS} tareas en ${SECTION_COUNT} secciones, ordenada en seis grupos.`, en: `A guide of ${TASKS} tasks in ${SECTION_COUNT} sections, organised in six groups.` } as L,
  groups: [
    { glyph: 'layers', t: { es: 'Base del negocio', en: 'Business base' } as L, d: { es: 'Identidad y kit de marca: lo que todo lo demás copia.', en: 'Identity and brand kit: what everything else copies.' } as L },
    { glyph: 'monitor', t: { es: 'Sitio web y medición', en: 'Website and measurement' } as L, d: { es: 'Un sitio que carga rápido y te dice qué funciona.', en: 'A site that loads fast and tells you what works.' } as L },
    { glyph: 'pin', t: { es: 'Buscadores y mapas', en: 'Search engines and maps' } as L, d: { es: 'Google, Apple Maps y las respuestas de la IA.', en: 'Google, Apple Maps and AI answers.' } as L },
    { glyph: 'chat', t: { es: 'Redes sociales', en: 'Social networks' } as L, d: { es: 'Perfiles completos y coherentes en cada red.', en: 'Complete, consistent profiles on every network.' } as L },
    { glyph: 'trend', t: { es: 'Publicidad y operación', en: 'Advertising and operation' } as L, d: { es: 'WhatsApp, correo que no cae en spam, seguridad y ley de privacidad.', en: 'WhatsApp, email that does not land in spam, security and privacy law.' } as L },
    { glyph: 'bolt', t: { es: 'Automatización', en: 'Automation' } as L, d: { es: 'Quitarte trabajo repetitivo cuando lo básico ya está.', en: 'Take repetitive work off your plate once the basics are done.' } as L },
  ] as { glyph: 'layers' | 'monitor' | 'pin' | 'chat' | 'trend' | 'bolt'; t: L; d: L }[],
}

export const features = {
  title: { es: 'Lo que lo hace útil', en: 'What makes it useful' } as L,
  items: [
    { glyph: 'layers', t: { es: 'La memoria de tu negocio', en: 'Your business memory' } as L, d: { es: 'Nombre, dirección, horarios, descripciones, logos y documentos se guardan una vez y se reutilizan en cada perfil. Conecta ChatGPT o Claude y tu asistente responde con los datos reales de tu negocio.', en: 'Name, address, hours, descriptions, logos and documents are saved once and reused on every profile. Connect ChatGPT or Claude and your assistant answers with your business facts.' } as L },
    { glyph: 'sparkle', t: { es: 'Plan con IA', en: 'AI plan' } as L, d: { es: 'Solo ves lo que necesitas. El resto está a un clic.', en: 'You only see what you need. The rest is one click away.' } as L },
    { glyph: 'calendar', t: { es: 'Quién y cuánto tarda', en: 'Who and how long' } as L, d: { es: 'Cada tarea dice si la haces tú o un desarrollador, y cuánto toma. Un botón copia la ficha para tu desarrollador.', en: 'Each task says whether you or a developer should do it, and how long it takes. A button copies the brief for your developer.' } as L },
    { glyph: 'users', t: { es: 'Prompts listos para tu IA', en: 'Ready prompts for your AI' } as L, d: { es: 'Prompts listos para copiar en tu propio asistente de IA, en todos los planes. En los planes pagos, "Hazlo con IA".', en: 'Prompts ready to copy into your own AI assistant, on every plan. On paid plans, "Do it with AI".' } as L },
    { glyph: 'palette', t: { es: 'Kit de marca', en: 'Brand kit' } as L, d: { es: 'Logo, colores y archivos en un solo lugar.', en: 'Logo, colours and files in one place.' } as L },
    { glyph: 'briefcase', t: { es: 'Equipo y varias empresas', en: 'Team and several companies' } as L, d: { es: 'Varias empresas en una cuenta e invitas a tu equipo como dueños o editores.', en: 'Several companies in one account, and you invite your team as owners or editors.' } as L },
  ] as { glyph: 'layers' | 'sparkle' | 'calendar' | 'users' | 'palette' | 'briefcase'; t: L; d: L }[],
}

export const SHOW_TESTIMONIALS = false // keep false until José fills in real quotes below

// PLACEHOLDERS: these three cards are examples, not real people. Replace them with real quotes
// (and remove the "Ejemplo" badge) before sharing the page with anyone.
export const testimonials = {
  title: { es: 'Lo que dicen', en: 'What people say' } as L,
  items: [
    { quote: { es: 'Aquí va una frase real de un cliente sobre cómo le ayudó la herramienta.', en: 'A real customer quote about how the tool helped goes here.' } as L, who: { es: 'Nombre Apellido, Negocio', en: 'First Last, Business' } as L },
    { quote: { es: 'Aquí va otra frase real, corta y concreta.', en: 'Another real quote goes here, short and specific.' } as L, who: { es: 'Nombre Apellido, Negocio', en: 'First Last, Business' } as L },
    { quote: { es: 'Aquí va una tercera frase real de otro tipo de negocio.', en: 'A third real quote from a different kind of business goes here.' } as L, who: { es: 'Nombre Apellido, Negocio', en: 'First Last, Business' } as L },
  ],
}

export type Feature = { t: L; soon?: boolean }
export type Plan = { id: string; name: string; priceUsd: number; period: 'month'; tagline: L; features: Feature[]; dev?: L; cta: L; highlighted: boolean }
const F = (es: string, en: string, soon?: boolean): Feature => ({ t: { es, en }, soon })
const API: L = { es: 'Para desarrolladores y agencias: API y conector MCP', en: 'For developers and agencies: API and MCP connector' }
// Provisional prices approved by José on 2026-12-12 (source: marketing/facts/offers.md). Change them here only.
// `soon` marks paid features not built yet (no scheduler or report export in the back end): they show a "Pronto" badge.
export const plans: Plan[] = [
  { id: 'free', name: 'Gratis', priceUsd: 0, period: 'month', highlighted: false, tagline: { es: 'Para empezar a ordenar lo básico', en: 'To start sorting out the basics' },
    features: [F('1 empresa, solo tú', '1 company, just you'), F('Revisión del sitio', 'Website check'), F('Guía completa', 'Full guide'), F('Ficha para tu desarrollador', 'Brief for your developer'), F('Prompts listos para copiar en tu propio asistente de IA', 'Prompts ready to copy into your own AI assistant')],
    cta: { es: 'Empezar gratis', en: 'Start free' } },
  { id: 'esencial', name: 'Esencial', priceUsd: 6, period: 'month', highlighted: false, tagline: { es: 'Para no perder el hilo', en: 'To keep on track' },
    features: [F('1 empresa, tú y 1 persona más', '1 company, you and 1 more person'), F('Todo lo de Gratis', 'Everything in Free'), F('Hazlo con IA', 'Do it with AI'), F('Plan y borradores con IA', 'AI plan and drafts'), F('Revisión mensual y alertas', 'Monthly check and alerts', true)],
    dev: API, cta: { es: 'Elegir Esencial', en: 'Choose Esencial' } },
  { id: 'pro', name: 'Pro', priceUsd: 15, period: 'month', highlighted: true, tagline: { es: 'Para un negocio con equipo', en: 'For a business with a team' },
    features: [F('Hasta 3 empresas, equipo de hasta 6', 'Up to 3 companies, team of up to 6'), F('Todo lo de Esencial', 'Everything in Esencial'), F('Más uso de IA', 'More AI usage'), F('Prioridad en ayuda', 'Priority help', true)],
    dev: API, cta: { es: 'Elegir Pro', en: 'Choose Pro' } },
  { id: 'agencia', name: 'Agencia', priceUsd: 40, period: 'month', highlighted: false, tagline: { es: 'Para quien lleva varios clientes', en: 'For those who manage several clients' },
    features: [F('Hasta 10 empresas de clientes, equipo sin límite', 'Up to 10 client companies, unlimited team'), F('Todo lo de Pro', 'Everything in Pro'), F('Reportes con tu marca', 'Reports with your brand', true)],
    dev: API, cta: { es: 'Elegir Agencia', en: 'Choose Agencia' } },
]
export const pricing = {
  title: { es: 'Precios', en: 'Pricing' } as L,
  note: { es: 'Precios en USD. Los planes pagos estarán disponibles pronto; hoy puedes empezar gratis.', en: 'Prices in USD. Paid plans will be available soon; today you can start free.' } as L,
}

export const faq = {
  title: { es: 'Preguntas frecuentes', en: 'Frequently asked questions' } as L,
  items: [
    { q: { es: '¿Necesito saber de tecnología?', en: 'Do I need technical knowledge?' } as L, a: { es: 'No. Cada tarea dice si la haces tú o un desarrollador, y cuánto toma. Para las técnicas, un botón copia una ficha lista para pasársela a quien te ayude.', en: 'No. Each task says whether you or a developer should do it, and how long it takes. For technical ones, a button copies a ready brief to hand to whoever helps you.' } as L },
    { q: { es: '¿Qué hace la IA con mis datos?', en: 'What does the AI do with my data?' } as L, a: { es: 'Se usan solo para armar tu plan. Tus archivos se quedan en tu cuenta.', en: 'They are used only to build your plan. Your files stay in your account.' } as L },
    { q: { es: '¿Puedo usar IA para hacer las tareas?', en: 'Can I use AI to do the tasks?' } as L, a: { es: 'Sí. Todos los planes traen prompts listos para copiar en tu propio asistente de IA. En los planes pagos, "Hazlo con IA" la usa por ti.', en: 'Yes. Every plan has prompts ready to copy into your own AI assistant. On paid plans, "Do it with AI" uses it for you.' } as L },
    { q: { es: '¿Puedo cancelar?', en: 'Can I cancel?' } as L, a: { es: 'Sí. Hoy puedes empezar gratis y, cuando estén los planes pagos, podrás cancelar cuando quieras.', en: 'Yes. Today you can start free and, once paid plans are available, you will be able to cancel any time.' } as L },
    { q: { es: '¿Es solo para Panamá?', en: 'Is it only for Panama?' } as L, a: { es: 'Se hizo en Panamá, pero sirve para cualquier negocio que trabaje en español.', en: 'It was built in Panama, but it works for any business that operates in Spanish.' } as L },
    { q: { es: '¿Cuánto me cuesta la IA?', en: 'How much does the AI cost me?' } as L, a: { es: 'El uso de IA tiene un tope por cuenta, así que no hay cobros sorpresa.', en: 'AI usage has a cap per account, so there are no surprise charges.' } as L },
  ],
}

export const final = {
  h: { es: 'Empieza hoy, sin costo', en: 'Start today, at no cost' } as L,
  p: { es: 'Pon tu sitio web y en unos minutos tienes tu primer plan.', en: 'Enter your website and in a few minutes you have your first plan.' } as L,
}

export const footer = { company: 'Data-Shuffle', tag: { es: 'Una cooperativa de profesionales en Panamá.', en: 'A cooperative of professionals in Panama.' } as L }

export const legal = {
  terms: { es: 'Términos de uso', en: 'Terms of use' } as L,
  privacy: { es: 'Política de privacidad', en: 'Privacy policy' } as L,
}

export const signup = {
  title: { es: 'Crea tu cuenta gratis', en: 'Create your free account' } as L,
  email: { es: 'Correo', en: 'Email' } as L,
  password: { es: 'Contraseña', en: 'Password' } as L,
  rule: { es: 'Mínimo 10 caracteres.', en: 'At least 10 characters.' } as L,
  human: { es: 'Soy una persona, no un robot', en: "I'm a person, not a robot" } as L,
  submit: { es: 'Crear cuenta', en: 'Create account' } as L,
  have: { es: '¿Ya tienes cuenta?', en: 'Already have an account?' } as L,
  // TODO: store the acceptance (date and document version) when the terms are final.
  acceptPre: { es: 'Al crear tu cuenta aceptas los', en: 'By creating your account you accept the' } as L,
  acceptAnd: { es: 'y la', en: 'and the' } as L,
  haveLink: { es: 'Entrar', en: 'Sign in' } as L,
}
