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
  { id: 'tu-ia', label: { es: 'Tu IA', en: 'Your AI' } },
  { id: 'precios', label: { es: 'Precios', en: 'Pricing' } },
  { id: 'preguntas', label: { es: 'Preguntas', en: 'Questions' } },
]

export const ui = {
  soon: { es: 'Pronto', en: 'Soon' } as L,
  title: { es: 'Iapuru | Tu presencia en línea, paso a paso', en: 'Iapuru | Your online presence, step by step' } as L,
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
  eyebrow: { es: 'Para negocios que están empezando en internet', en: 'For businesses just getting started online' } as L,
  h1: { es: 'Pon tu negocio en internet, paso a paso', en: 'Put your business online, step by step' } as L,
  h1Accent: { es: 'sin saber de tecnología', en: 'no tech skills needed' } as L,
  sub: {
    es: 'No necesitas página web ni experiencia. Te decimos qué hacer primero y cómo, en palabras simples: tu ficha en Google, tu WhatsApp de negocio, tus redes. Y todo lo de tu negocio queda guardado en un solo lugar.',
    en: 'You do not need a website or experience. We tell you what to do first and how, in plain words: your Google listing, your business WhatsApp, your social profiles. And everything about your business stays in one place.',
  } as L,
  mockTitle: { es: 'Tu plan inicial', en: 'Your starter plan' } as L,
  mockStages: { es: ['Tu negocio', 'Google y mapas', 'Redes'], en: ['Your business', 'Google and maps', 'Social'] } as LL,
  mockNext: {
    es: ['Escribir la descripción de tu negocio', 'Crear tu ficha en Google', 'Activar WhatsApp Business'],
    en: ['Write your business description', 'Create your Google listing', 'Turn on WhatsApp Business'],
  } as LL,
  mockProgress: { es: 'Progreso', en: 'Progress' } as L,
  mockNextLabel: { es: 'Lo siguiente', en: 'Up next' } as L,
}

export const memory = {
  title: { es: 'La memoria de tu negocio', en: 'Your business memory' } as L,
  sub: { es: 'Guardas tus datos una sola vez y los usas en todas partes, siempre iguales. Tu asistente de IA también los puede leer.', en: 'Save your details once and use them everywhere, always the same. Your AI assistant can read them too.' } as L,
  center: { es: 'Tu negocio', en: 'Your business' } as L,
  centerItems: { es: ['Nombre y dirección', 'Horarios y teléfono', 'Descripción', 'Logo y colores'], en: ['Name and address', 'Hours and phone', 'Description', 'Logo and colours'] } as LL,
  // `group` picks the colour, the same one the task group has in the tool.
  nodes: [
    { t: { es: 'Google', en: 'Google' } as L, group: 'local' },
    { t: { es: 'Mapas', en: 'Maps' } as L, group: 'local' },
    { t: { es: 'WhatsApp', en: 'WhatsApp' } as L, group: 'social' },
    { t: { es: 'Instagram y Facebook', en: 'Instagram and Facebook' } as L, group: 'social' },
    { t: { es: 'Tu página web', en: 'Your website' } as L, group: 'web' },
    { t: { es: 'Tu asistente de IA', en: 'Your AI assistant' } as L, group: 'automation' },
  ] as { t: L; group: 'base' | 'web' | 'local' | 'social' | 'growth' | 'automation' }[],
}

export const connect = {
  title: { es: 'Conecta tu negocio a tu asistente de IA', en: 'Connect your business to your AI assistant' } as L,
  sub: { es: 'ChatGPT o Claude leen los datos reales de tu negocio y tu plan, y te ayudan con lo que te falta. Sin copiar y pegar.', en: 'ChatGPT or Claude read your real business details and your plan, and help you with what is missing. No copying and pasting.' } as L,
  steps: [
    { t: { es: 'Carga tus datos aquí', en: 'Add your details here' } as L, d: { es: 'Nombre, horarios, descripción, logo: lo que vas guardando en tu plan.', en: 'Name, hours, description, logo: what you save as you go through your plan.' } as L },
    { t: { es: 'Agrega el conector', en: 'Add the connector' } as L, d: { es: 'En Claude Code, ejecuta este comando (en otros asistentes, agrega un conector con la dirección del final):', en: 'In Claude Code, run this command (in other assistants, add a connector with the address at the end):' } as L },
    { t: { es: 'Inicia sesión y da permiso', en: 'Sign in and allow' } as L, d: { es: 'Escribe /mcp, elige Authenticate e inicia sesión. Verá todas tus empresas; marca "Permitir que haga cambios" si quieres que también llene datos. Lo desconectas cuando quieras.', en: 'Type /mcp, choose Authenticate and sign in. It sees all your companies; tick "Allow it to make changes" if you want it to fill in data too. You can disconnect it any time.' } as L },
  ],
  updateNote: { es: 'Después de una actualización, si falta una herramienta nueva, quita el conector y agrégalo de nuevo.', en: 'After an update, if a new tool is missing, remove and add the connector again.' } as L,
  askTitle: { es: 'Qué le puedes pedir', en: 'What you can ask' } as L,
  asks: {
    es: ['¿Qué me falta para aparecer en Google?', 'Escríbeme la bio de Instagram con los datos de mi negocio.', 'Prepara el mensaje de WhatsApp para pedir reseñas.'],
    en: ['What is missing for me to show up on Google?', 'Write my Instagram bio with my business details.', 'Draft the WhatsApp message to ask for reviews.'],
  } as LL,
  chatUser: { es: '¿Qué me falta para aparecer en Google?', en: 'What is missing for me to show up on Google?' } as L,
  chatBot: { es: 'Según tu plan, te faltan 3 cosas: verificar tu ficha de Google, subir fotos del local y poner tus horarios. Empecemos por la ficha: ...', en: 'According to your plan, 3 things are missing: verify your Google listing, add photos of your place and set your hours. Let us start with the listing: ...' } as L,
  devTitle: { es: 'Para desarrolladores y agencias', en: 'For developers and agencies' } as L,
  dev: {
    es: ['API con documentación abierta (OpenAPI)', 'Cada clave es de una empresa, solo lectura o lectura y escritura', 'Con límite diario según tu plan', 'Funciona con Claude Code, Cursor y cualquier cliente MCP'],
    en: ['API with open documentation (OpenAPI)', 'Each key belongs to one company, read-only or read and write', 'With a daily limit by plan', 'Works with Claude Code, Cursor and any MCP client'],
  } as LL,
  docs: { es: 'Ver la documentación de la API', en: 'See the API documentation' } as L,
  plan: { es: 'Incluido desde el plan Esencial.', en: 'Included from the Essential plan.' } as L,
}

export const problems = {
  title: { es: '¿Te pasa esto?', en: 'Does this sound like you?' } as L,
  items: [
    { t: { es: 'No sabes por dónde empezar', en: 'You do not know where to start' } as L, d: { es: 'Hay cientos de consejos y ninguno es para tu negocio. Terminas sin hacer nada.', en: 'There are hundreds of tips and none is for your business. You end up doing nothing.' } as L },
    { t: { es: 'Te buscan y no te encuentran', en: 'People look for you and do not find you' } as L, d: { es: 'Buscan tu tipo de negocio cerca de ellos y aparece tu competencia, no tú.', en: 'People search for your kind of business nearby and your competitors show up, not you.' } as L },
    { t: { es: 'No tienes página web', en: 'You do not have a website' } as L, d: { es: 'No hace falta empezar por ahí. Primero va lo básico: tu ficha en Google, tu WhatsApp y tus redes.', en: 'You do not have to start there. The basics come first: your Google listing, your WhatsApp and your social profiles.' } as L },
  ],
}

const TASKS = SECTIONS.reduce((n, s) => n + s.items.length, 0)
const SECTION_COUNT = SECTIONS.length

export const how = {
  title: { es: 'Cómo funciona', en: 'How it works' } as L,
  steps: [
    { t: { es: 'Cuéntanos de tu negocio', en: 'Tell us about your business' } as L, d: { es: 'Qué tipo de negocio es, qué vendes y a quién. Si ya tienes página web o redes, las revisamos.', en: 'What kind of business it is, what you sell and to whom. If you already have a website or social profiles, we check them.' } as L },
    { t: { es: 'Recibes tu plan inicial', en: 'Get your starter plan' } as L, d: { es: 'Unas 30 tareas pensadas para tu tipo de negocio, en orden. Lo demás queda a un clic, para cuando lo necesites.', en: 'About 30 tasks chosen for your kind of business, in order. The rest is one click away, for when you need it.' } as L },
    { t: { es: 'Avanzas paso a paso', en: 'Go step by step' } as L, d: { es: 'Cada tarea te dice qué hacer, dónde hacer clic y cuánto toma. Las técnicas traen una ficha para quien te ayude.', en: 'Each task tells you what to do, where to click and how long it takes. Technical ones come with a brief for whoever helps you.' } as L },
    { t: { es: 'La IA te da una mano', en: 'AI gives you a hand' } as L, d: { es: 'Copia un prompt listo en ChatGPT, Claude o Gemini, o, en los planes pagos, usa "Hazlo con IA" aquí mismo.', en: 'Copy a ready prompt into ChatGPT, Claude or Gemini, or, on paid plans, use "Do it with AI" right here.' } as L },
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
    { glyph: 'browser', t: { es: 'Revisión de tu sitio', en: 'Website check' } as L, d: { es: 'Si ya tienes página web, la revisamos: si abre segura, si carga rápido y si tiene tus redes, teléfono y WhatsApp.', en: 'If you already have a website, we check it: whether it opens securely, loads fast and shows your social profiles, phone and WhatsApp.' } as L },
    { glyph: 'sparkle', t: { es: 'Plan con IA', en: 'AI plan' } as L, d: { es: 'Solo ves lo que necesitas. El resto está a un clic.', en: 'You only see what you need. The rest is one click away.' } as L },
    { glyph: 'calendar', t: { es: 'Quién y cuánto tarda', en: 'Who and how long' } as L, d: { es: 'Cada tarea dice si la haces tú o un desarrollador, y cuánto toma. Un botón copia la ficha para tu desarrollador.', en: 'Each task says whether you or a developer should do it, and how long it takes. A button copies the brief for your developer.' } as L },
    { glyph: 'users', t: { es: 'Prompts listos para tu IA', en: 'Ready prompts for your AI' } as L, d: { es: 'Prompts listos para copiar en tu propio asistente de IA, en todos los planes. En los planes pagos, "Hazlo con IA".', en: 'Prompts ready to copy into your own AI assistant, on every plan. On paid plans, "Do it with AI".' } as L },
    { glyph: 'palette', t: { es: 'Kit de marca', en: 'Brand kit' } as L, d: { es: 'Logo, colores y archivos en un solo lugar.', en: 'Logo, colours and files in one place.' } as L },
    { glyph: 'briefcase', t: { es: 'Equipo y varias empresas', en: 'Team and several companies' } as L, d: { es: 'Varias empresas en una cuenta e invitas a tu equipo como dueños o editores.', en: 'Several companies in one account, and you invite your team as owners or editors.' } as L },
  ] as { glyph: 'browser' | 'sparkle' | 'calendar' | 'users' | 'palette' | 'briefcase'; t: L; d: L }[],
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
export type Plan = { id: string; name: L; priceUsd: number; period: 'month'; tagline: L; features: Feature[]; dev?: L; cta: L; highlighted: boolean }
const F = (es: string, en: string, soon?: boolean): Feature => ({ t: { es, en }, soon })
const API: L = { es: 'Para desarrolladores y agencias: API y conector MCP', en: 'For developers and agencies: API and MCP connector' }
// Provisional prices approved by José on 2026-12-12 (source: marketing/facts/offers.md). Change them here only.
// `soon` marks paid features not built yet (no scheduler or report export in the back end): they show a "Pronto" badge.
export const plans: Plan[] = [
  { id: 'free', name: { es: 'Gratis', en: 'Free' }, priceUsd: 0, period: 'month', highlighted: false, tagline: { es: 'Para empezar a ordenar lo básico', en: 'To start sorting out the basics' },
    features: [F('1 empresa, solo tú', '1 company, just you'), F('Revisión del sitio', 'Website check'), F('Guía completa', 'Full guide'), F('Ficha para tu desarrollador', 'Brief for your developer'), F('Prompts listos para copiar en tu propio asistente de IA', 'Prompts ready to copy into your own AI assistant')],
    cta: { es: 'Empezar gratis', en: 'Start free' } },
  { id: 'esencial', name: { es: 'Esencial', en: 'Essential' }, priceUsd: 6, period: 'month', highlighted: false, tagline: { es: 'Para no perder el hilo', en: 'To keep on track' },
    features: [F('1 empresa, tú y 1 persona más', '1 company, you and 1 more person'), F('Todo lo de Gratis', 'Everything in Free'), F('Hazlo con IA', 'Do it with AI'), F('Plan y borradores con IA', 'AI plan and drafts'), F('Revisión mensual y alertas', 'Monthly check and alerts', true)],
    dev: API, cta: { es: 'Elegir Esencial', en: 'Choose Essential' } },
  { id: 'pro', name: { es: 'Pro', en: 'Pro' }, priceUsd: 15, period: 'month', highlighted: true, tagline: { es: 'Para un negocio con equipo', en: 'For a business with a team' },
    features: [F('Hasta 3 empresas, equipo de hasta 6', 'Up to 3 companies, team of up to 6'), F('Todo lo de Esencial', 'Everything in Essential'), F('Más uso de IA', 'More AI usage'), F('Prioridad en ayuda', 'Priority help', true)],
    dev: API, cta: { es: 'Elegir Pro', en: 'Choose Pro' } },
  { id: 'agencia', name: { es: 'Agencia', en: 'Agency' }, priceUsd: 40, period: 'month', highlighted: false, tagline: { es: 'Para quien lleva varios clientes', en: 'For those who manage several clients' },
    features: [F('Hasta 10 empresas de clientes, equipo sin límite', 'Up to 10 client companies, unlimited team'), F('Todo lo de Pro', 'Everything in Pro'), F('Reportes con tu marca', 'Reports with your brand', true)],
    dev: API, cta: { es: 'Elegir Agencia', en: 'Choose Agency' } },
]
export const pricing = {
  title: { es: 'Precios', en: 'Pricing' } as L,
  note: { es: 'Precios en USD. Los planes pagos estarán disponibles pronto; hoy puedes empezar gratis.', en: 'Prices in USD. Paid plans will be available soon; today you can start free.' } as L,
}

export const faq = {
  title: { es: 'Preguntas frecuentes', en: 'Frequently asked questions' } as L,
  items: [
    { q: { es: '¿Necesito saber de tecnología?', en: 'Do I need technical knowledge?' } as L, a: { es: 'No. Cada tarea dice si la haces tú o un desarrollador, y cuánto toma. Para las técnicas, un botón copia una ficha lista para pasársela a quien te ayude.', en: 'No. Each task says whether you or a developer should do it, and how long it takes. For technical ones, a button copies a ready brief to hand to whoever helps you.' } as L },
    { q: { es: '¿Necesito tener página web?', en: 'Do I need a website?' } as L, a: { es: 'No. Muchas tareas no la necesitan: tu ficha en Google, WhatsApp Business y tus redes. Si más adelante quieres una, la guía te dice qué debe tener.', en: 'No. Many tasks do not need one: your Google listing, WhatsApp Business and your social profiles. If you want one later, the guide tells you what it should have.' } as L },
    { q: { es: '¿Qué hace la IA con mis datos?', en: 'What does the AI do with my data?' } as L, a: { es: 'Se usan solo para armar tu plan. Tus archivos se quedan en tu cuenta.', en: 'They are used only to build your plan. Your files stay in your account.' } as L },
    { q: { es: '¿Puedo usar IA para hacer las tareas?', en: 'Can I use AI to do the tasks?' } as L, a: { es: 'Sí. Todos los planes traen prompts listos para copiar en tu propio asistente de IA. En los planes pagos, "Hazlo con IA" la usa por ti.', en: 'Yes. Every plan has prompts ready to copy into your own AI assistant. On paid plans, "Do it with AI" uses it for you.' } as L },
    { q: { es: '¿Puedo cancelar?', en: 'Can I cancel?' } as L, a: { es: 'Sí. Hoy puedes empezar gratis y, cuando estén los planes pagos, podrás cancelar cuando quieras.', en: 'Yes. Today you can start free and, once paid plans are available, you will be able to cancel any time.' } as L },
    { q: { es: '¿Es solo para Panamá?', en: 'Is it only for Panama?' } as L, a: { es: 'Se hizo en Panamá, pero sirve para cualquier negocio que trabaje en español.', en: 'It was built in Panama, but it works for any business that operates in Spanish.' } as L },
    { q: { es: '¿Cuánto me cuesta la IA?', en: 'How much does the AI cost me?' } as L, a: { es: 'En Gratis no usamos IA de nuestro lado: copias los prompts en tu propio asistente. En los planes pagos la IA está incluida, con un tope por cuenta para que no haya sorpresas.', en: 'On Free we do not run AI on our side: you copy the prompts into your own assistant. On paid plans AI is included, with a cap per account so there are no surprises.' } as L },
  ],
}

export const final = {
  h: { es: 'Empieza hoy, sin costo', en: 'Start today, at no cost' } as L,
  p: { es: 'Responde unas preguntas sobre tu negocio y recibe tu primer plan. No necesitas tener página web.', en: 'Answer a few questions about your business and get your first plan. You do not need a website.' } as L,
}

export const footer = { company: 'Data-Shuffle', maker: { es: 'Hecho por Data-Shuffle', en: 'Made by Data-Shuffle' } as L }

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
