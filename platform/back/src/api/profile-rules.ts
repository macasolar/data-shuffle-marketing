// The business profile wizard for the public API: its questions, and the rules that hide tasks of the guide.
// Ported from front/src/checklist/profile.ts (the portal's source of truth); tests/profile-rules.test.ts fails if they drift.
type Text = { es: string; en: string };
export type Question = { key: string; title: Text; help?: Text; askWhen?: string; options: { value: string; label: Text; example?: Text }[] };

export const NETWORKS = ["facebook", "instagram", "whatsapp", "linkedin", "tiktok", "youtube", "x", "threads", "pinterest"];

/** Languages offered as "other languages" (ids are ISO 639-1; same list as the portal's profile.ts). */
export const LANGUAGES = ["es", "en", "pt", "fr", "de", "it"];
export const LANGUAGE_NAME: Record<string, string> = { es: "Spanish", en: "English", pt: "Portuguese", fr: "French", de: "German", it: "Italian" };
/** The other languages the company writes copy in (valid ids, never the main one): the only ones `field@lang` accepts. */
export function otherLanguages(values: Record<string, string> | undefined): string[] {
  return (values?.languages ?? "").split(",").filter((l) => LANGUAGES.includes(l) && l !== values?.language);
}

export const QUESTIONS: Question[] = [
  { key: "type", title: {"es":"¿Qué tipo de negocio tienes?","en":"What kind of business do you have?"}, options: [
    {"value":"food","label":{"es":"Restaurante o comida","en":"Restaurant or food"}},
    {"value":"health","label":{"es":"Salud (clínica, consultorio)","en":"Health (clinic, practice)"}},
    {"value":"beauty","label":{"es":"Belleza y bienestar","en":"Beauty and wellness"}},
    {"value":"retail","label":{"es":"Tienda o comercio","en":"Shop or retail"}},
    {"value":"tourism","label":{"es":"Turismo y hospedaje","en":"Tourism and lodging"}},
    {"value":"services","label":{"es":"Servicios profesionales","en":"Professional services"}},
    {"value":"software","label":{"es":"Software, app o plataforma en línea","en":"Software, app or online platform"}},
    {"value":"education","label":{"es":"Educación","en":"Education"}},
    {"value":"other","label":{"es":"Otro","en":"Other"}},
  ] },
  { key: "model", title: {"es":"¿Qué papel tiene internet en tu negocio?","en":"What role does the internet play in your business?"}, options: [
    {"value":"local","label":{"es":"Vendemos en persona; internet es para que nos encuentren","en":"We sell in person; online is to be found"},"example":{"es":"Restaurante, clínica, taller, tienda con mostrador","en":"Restaurant, clinic, workshop, shop with a counter"}},
    {"value":"showcase","label":{"es":"La web es la vitrina; cerramos por teléfono, WhatsApp o reunión","en":"The website is our showcase; we close by phone, WhatsApp or meetings"},"example":{"es":"Consultora, agencia, abogado, constructora","en":"Consultancy, agency, lawyer, construction company"}},
    {"value":"social","label":{"es":"Vendemos por redes y WhatsApp, sin tienda en la web","en":"We sell through social media and WhatsApp, with no web store"},"example":{"es":"Tienda de Instagram, comida casera, venta por catálogo","en":"Instagram shop, home-made food, catalogue sales"}},
    {"value":"hybrid","label":{"es":"Vendemos en línea con carrito, y también en persona","en":"We sell online with checkout, and in person too"},"example":{"es":"Tienda con tienda en línea, restaurante con pedidos","en":"Shop with an online store, restaurant with ordering"}},
    {"value":"online","label":{"es":"Somos 100% en línea","en":"We are 100% online"},"example":{"es":"E-commerce sin local, SaaS, cursos, productos digitales","en":"E-commerce with no shop, SaaS, courses, digital products"}},
  ] },
  { key: "sells", title: {"es":"¿Qué vendes en línea?","en":"What do you sell online?"}, askWhen: "Ask only when model is hybrid or online.", options: [
    {"value":"physical","label":{"es":"Productos físicos con envío o retiro","en":"Physical products, shipped or picked up"}},
    {"value":"digital","label":{"es":"Productos digitales o suscripciones","en":"Digital products or subscriptions"}},
    {"value":"services","label":{"es":"Servicios que se reservan y pagan en línea","en":"Services booked and paid online"}},
  ] },
  { key: "visits", title: {"es":"¿Cómo atiendes en persona?","en":"How do you serve customers in person?"}, askWhen: "Ask only when model is not online.", options: [
    {"value":"come","label":{"es":"Los clientes vienen a mi local u oficina","en":"Customers come to my place"}},
    {"value":"go","label":{"es":"Yo voy a ellos o entrego (zona de servicio)","en":"I go to them or deliver (service area)"}},
    {"value":"none","label":{"es":"No atendemos en persona","en":"We do not meet customers in person"}},
  ] },
  { key: "stage", title: {"es":"¿Qué tan avanzado estás en internet?","en":"How far along are you online?"}, help: {"es":"No oculta nada: ordena la guía por etapas.","en":"It hides nothing: it orders the guide in stages."}, options: [
    {"value":"zero","label":{"es":"Empiezo de cero","en":"Starting from zero"},"example":{"es":"Sin web ni perfiles, o no sé qué hay","en":"No website or profiles, or I do not know what exists"}},
    {"value":"basics","label":{"es":"Tengo lo básico","en":"I have the basics"},"example":{"es":"Web y algunos perfiles, nunca revisados","en":"A website and some profiles, never reviewed"}},
    {"value":"established","label":{"es":"Estamos establecidos","en":"We are established"},"example":{"es":"Web, redes activas y tal vez anuncios","en":"Website, active social media and maybe ads"}},
  ] },
  { key: "goal", title: {"es":"¿Qué quieres conseguir primero?","en":"What do you want most right now?"}, help: {"es":"Pone primero las tareas que más ayudan a eso.","en":"It puts first the tasks that help most with that."}, options: [
    {"value":"contact","label":{"es":"Más llamadas y mensajes","en":"More calls and messages"}},
    {"value":"visits","label":{"es":"Más visitas al local","en":"More visits to the shop"}},
    {"value":"sales","label":{"es":"Más ventas en línea","en":"More online sales"}},
    {"value":"found","label":{"es":"Que me encuentren por mi servicio","en":"Be found for my service"}},
    {"value":"hire","label":{"es":"Contratar personal","en":"Hire staff"}},
    {"value":"trust","label":{"es":"Que confíen en mí y me conozcan","en":"Be known and trusted"}},
  ] },
  { key: "customers", title: {"es":"¿Quiénes son tus clientes?","en":"Who are your customers?"}, options: [
    {"value":"b2c","label":{"es":"Personas","en":"People"}},
    {"value":"b2b","label":{"es":"Empresas","en":"Companies"}},
    {"value":"both","label":{"es":"Ambos","en":"Both"}},
  ] },
  { key: "bookings", title: {"es":"¿Tus clientes reservan citas o turnos?","en":"Do customers book appointments?"}, options: [
    {"value":"yes","label":{"es":"Sí","en":"Yes"}},
    {"value":"no","label":{"es":"No","en":"No"}},
  ] },
  { key: "markets", title: {"es":"¿En cuántos idiomas o países vendes?","en":"In how many languages or countries do you sell?"}, options: [
    {"value":"one","label":{"es":"Uno","en":"One"}},
    {"value":"many","label":{"es":"Varios","en":"Several"}},
  ] },
  { key: "language", title: {"es":"¿En qué idioma escribes los textos de tu negocio?","en":"What language do you write your business copy in?"}, help: {"es":"Es el idioma principal; los otros idiomas se eligen al final.","en":"This is the main language; other languages are chosen at the end."}, options: [
    {"value":"es","label":{"es":"Español","en":"Spanish"}},
    {"value":"en","label":{"es":"Inglés","en":"English"}},
    {"value":"pt","label":{"es":"Portugués","en":"Portuguese"}},
    {"value":"fr","label":{"es":"Francés","en":"French"}},
    {"value":"other","label":{"es":"Otro","en":"Other"}},
  ] },
  { key: "team", title: {"es":"¿Cuántas personas se ocupan de esto?","en":"How many people work on this?"}, options: [
    {"value":"solo","label":{"es":"Solo yo","en":"Just me"}},
    {"value":"small","label":{"es":"De 2 a 10","en":"2 to 10"}},
    {"value":"large","label":{"es":"Más de 10","en":"More than 10"}},
  ] },
  { key: "ads", title: {"es":"¿Vas a pagar publicidad?","en":"Will you run paid ads?"}, options: [
    {"value":"no","label":{"es":"No por ahora","en":"Not for now"}},
    {"value":"small","label":{"es":"Con poco presupuesto","en":"With a small budget"}},
    {"value":"yes","label":{"es":"Sí, de forma regular","en":"Yes, regularly"}},
  ] },
];

/** Profile values that are neither a question nor the two free answers: "done" closes the wizard, "force" is kept by the portal. */
export const PROFILE_KEYS = [...QUESTIONS.map((q) => q.key), "site", "networks", "languages", "done"];

/** Only answers that are a valid option count, like the portal; `site`, `networks` and `force` are free. */
export function parseAnswers(values: Record<string, string> | undefined): Record<string, string> {
  const a: Record<string, string> = {};
  for (const q of QUESTIONS) {
    const v = values?.[q.key];
    if (v && q.options.some((o) => o.value === v)) a[q.key] = v;
  }
  if (values?.networks) a.networks = values.networks;
  if (values?.languages) a.languages = values.languages;
  return a;
}

const WHY = {
  noInPerson: "you do not serve customers in person",
  noPremises: "customers do not come to your place",
  noStore: "you do not sell with checkout on your website",
  noPhysical: "you do not sell physical products online",
  noBookings: "you do not take bookings",
  oneMarket: "you sell in one language or country",
  solo: "you run it alone",
  b2b: "your customers are companies",
  b2c: "your customers are people",
  network: "you did not choose that network",
};
type Why = keyof typeof WHY;
type Rule = (a: Record<string, string>, nets: Set<string>) => Why | null;

// Only the rules that HIDE a task (the portal also lowers priorities, which the API does not show).
const noStore = (a: Record<string, string>) => a.model === "local" || a.model === "showcase" || a.model === "social";
const visits = (a: Record<string, string>) => (a.model === "online" ? "none" : a.visits);
const unless = (net: string): Rule => (_a, nets) => (nets.size && !nets.has(net) ? "network" : null);
const unlessAny = (...ns: string[]): Rule => (_a, nets) => (nets.size && !ns.some((n) => nets.has(n)) ? "network" : null);
const noVisitors: Rule = (a) => (visits(a) === "none" ? "noInPerson" : null);

const SECTION_RULES: Record<string, Rule> = {
  "google-profile": noVisitors,
  whatsapp: unless("whatsapp"),
  "apple-maps": noVisitors,
  bookings: (a) => (a.bookings === "no" ? "noBookings" : null),
  linkedin: unless("linkedin"),
  tiktok: unless("tiktok"),
};
const ITEM_RULES: Record<string, Rule> = {
  "bing-places": noVisitors,
  "yellow-pages-pa": noVisitors,
  waze: (a) => (visits(a) !== undefined && visits(a) !== "come" ? "noPremises" : null),
  "b2b-directories": (a) => (a.customers === "b2c" ? "b2c" : null),
  hreflang: (a) => (a.markets === "one" ? "oneMarket" : null),
  "merchant-center": (a) => (noStore(a) ? "noStore" : a.sells && a.sells !== "physical" ? "noPhysical" : null),
  "meta-pixel-capi": unlessAny("facebook", "instagram"),
  "meta-ad-account": unlessAny("facebook", "instagram"),
  "linkedin-insight-campaign": unless("linkedin"),
  "tiktok-ads-manager": unless("tiktok"),
  "tiktok-pixel-events-api": unless("tiktok"),
  "crm-assignment": (a) => (a.team === "solo" ? "solo" : null),
  "bookings-google": noVisitors,
  "meta-portfolio": unlessAny("facebook", "instagram", "whatsapp"),
  "meta-business-verification": unlessAny("facebook", "instagram", "whatsapp"),
  "meta-agency-partners": unlessAny("facebook", "instagram", "whatsapp"),
  "meta-domain": unlessAny("facebook", "instagram"),
  "meta-one-verified": unlessAny("facebook", "instagram"),
  "meta-instagram-link": unless("instagram"),
  "youtube-channel": unless("youtube"),
  "other-x": unless("x"),
  "other-threads": unless("threads"),
  "other-pinterest": unless("pinterest"),
  "messages-meta-automatic": unlessAny("facebook", "instagram"),
};
for (const id of ["meta-facebook-page", "meta-facebook-info", "meta-facebook-images", "meta-facebook-access"]) ITEM_RULES[id] = unless("facebook");
for (const id of ["meta-instagram-professional", "meta-instagram-profile", "meta-instagram-highlights"]) ITEM_RULES[id] = unless("instagram");
/** Never hidden, whatever the answers: they protect the business. */
const ALWAYS = new Set(["two-admins", "two-step-verification", "password-manager", "privacy-policy"]);

/** Why the profile rules a task out (English), or null when it applies. A task listed in the profile's `force` is never ruled out. */
export function whyNot(values: Record<string, string> | undefined, sectionId: string, taskId: string): string | null {
  if (ALWAYS.has(taskId) || (values?.force ?? "").split(",").includes(taskId)) return null;
  const a = parseAnswers(values);
  const nets = new Set((a.networks ?? "").split(",").filter(Boolean));
  const why = ITEM_RULES[taskId]?.(a, nets) ?? SECTION_RULES[sectionId]?.(a, nets) ?? null;
  return why && `Does not apply: ${WHY[why]}.`;
}

/** The wizard for an assistant: each question in one language, with the free answers and how to run it. */
export function profileQuestions(lang: "en" | "es") {
  return {
    how: "Ask one question at a time, in the language of the person. Any answer can be skipped (never guess one). Save with set_profile, all answers at once or as you go. When the person has answered or skipped everything, call set_profile with done set to 1 so the portal does not open the wizard again. Use create_company first if list_companies is empty.",
    questions: QUESTIONS.map((q) => ({
      key: q.key,
      title: q.title[lang],
      help: q.help?.[lang] ?? null,
      askWhen: q.askWhen ?? null,
      options: q.options.map((o) => ({ value: o.value, label: o.label[lang], example: o.example?.[lang] ?? null })),
    })),
    freeAnswers: [
      { key: "site", title: lang === "es" ? "Dirección del sitio web del negocio (opcional), por ejemplo https://ejemplo.com" : "Website address of the business (optional), for example https://example.com" },
      {
        key: "networks",
        title: `${lang === "es" ? "Redes sociales que el negocio usa o quiere usar (opcional): lista separada por comas de" : "Social networks the business uses or wants (optional): a comma list of"} ${NETWORKS.join(", ")}`,
      },
      {
        key: "languages",
        title: `${lang === "es" ? "Otros idiomas en que el negocio escribe sus textos (opcional): lista separada por comas de" : "Other languages the business also writes its copy in (optional): a comma list of"} ${LANGUAGES.join(", ")}. ${lang === "es" ? "El idioma principal es la pregunta language." : "The main language is the question language."}`,
      },
    ],
  };
}
