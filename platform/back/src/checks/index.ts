// Deterministic output checks (guardrail 4). Ported from ds/check.py and from the website repo's
// scripts/check-voz.mjs (the filler-phrase table of claude/post/voz.md).
import type { KbEntry } from "../connectors/types.js";
import { isWhatsappTarget, LINK_MARKER } from "../engine/links.js";

export type Problem = { where: string; message: string };
export type CheckResult = { problems: Problem[]; warnings: Problem[] };

// Written as an escape: the character itself must not appear in this repo.
export const EM_DASH = "\u2014";

// Word limits per template (ds/check.py LIMITES, kept in step with brand/templates/README.md).
// The canvas has a fixed height: a longer text does not wrap, it falls off the image.
export const WORD_LIMITS: Record<string, Record<string, number>> = {
  linkedin: { kicker: 5, titulo: 12, cuerpo: 22, cta: 7 },
  instagram: { kicker: 5, titulo: 10, cuerpo: 28, cta: 7 },
  // A carousel's titulo and cuerpo live in `slides` (SLIDE_LIMITS); its templateFields carry kicker and cta.
  "instagram-carousel": { kicker: 5, cta: 7 },
  google: { kicker: 5, titulo: 10, cuerpo: 26, cta: 7 },
  // v2 (brand/templates/README.md, "Plantillas v2"). whatsapp and ref are set by the code, never checked here.
  "linkedin-v2": { kicker: 4, titulo: 8, cuerpo: 20 },
  "instagram-v2": { kicker: 4, titulo: 8, cuerpo: 16 },
  "google-v2": { kicker: 4, titulo: 6, cuerpo: 10 },
  "case-card": { sector: 3, problema: 12, solucion: 12, resultado: 8 },
  testimonial: { cita: 30, nombre: 4, empresa: 5 },
  "big-number": { que_es: 8, contexto: 16, fuente: 6 },
  "before-after": { titulo: 6, antes_1: 4, antes_2: 4, antes_3: 4, despues_1: 4, despues_2: 4, despues_3: 4 },
  question: { pregunta: 10, respuesta: 20 },
  // The carousel family: the cover and the close page are checked on their own fields below
  // (CAROUSEL_PAGES), the middle slides on `slides` (CAROUSEL_SLIDE_LIMITS).
  carousel: {},
};

/** Fields counted in characters, not words: big-number's numero must fit its box. */
export const CHAR_LIMITS: Record<string, Record<string, number>> = { "big-number": { numero: 7 } };

/** The v2 carousel's first and last page: a field `x` applies to both, `cover.x` / `close.x` override it on one. */
export const CAROUSEL_PAGES: Record<"cover" | "close", Record<string, number>> = {
  cover: { kicker: 3, titulo: 7, promesa: 10 },
  close: { titulo: 6, cta: 12 },
};

export const SLIDE_LIMITS = { title: 9, body: 30 };
export const CAROUSEL_SLIDE_LIMITS = { title: 8, body: 24 };
const CAROUSELS = new Set(["instagram-carousel", "carousel"]);

/** Words as a reader counts them, with the <b> accent markup removed. */
export const words = (value: string) => value.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;

/** Every string in a value, with its path. */
export function strings(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path || "(raíz)", value]];
  if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, `${path}[${i}]`));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => strings(v, path ? `${path}.${k}` : k));
  }
  return [];
}

export function checkEmDash(output: unknown): CheckResult {
  const problems = strings(output)
    .filter(([, s]) => s.includes(EM_DASH))
    .map(([where]) => ({ where, message: "raya larga (U+2014), prohibida en todo el proyecto" }));
  return { problems, warnings: [] };
}

export function checkWordLimits(output: unknown): CheckResult {
  const problems: Problem[] = [];
  const posts = (output as { posts?: unknown }).posts;
  if (!Array.isArray(posts)) return { problems, warnings: [] };
  type Post = { template?: string; templateFields?: Record<string, string>; slides?: { title: string; body: string }[] };
  posts.forEach((post: Post, i) => {
    const limits = post.template ? WORD_LIMITS[post.template] : undefined;
    if (!limits) {
      problems.push({ where: `posts[${i}].template`, message: `"${post.template}" no es una plantilla de brand/templates/` });
      return;
    }
    const fields = post.templateFields ?? {};
    const checkField = (value: string | undefined, limit: number, where: string, page = post.template) => {
      if (!value) problems.push({ where, message: "está vacío" });
      else if (words(value) > limit) problems.push({ where, message: `tiene ${words(value)} palabras, la plantilla ${page} admite ${limit}` });
    };
    for (const [field, limit] of Object.entries(limits)) checkField(fields[field], limit, `posts[${i}].templateFields.${field}`);
    for (const [field, limit] of Object.entries(CHAR_LIMITS[post.template!] ?? {})) {
      const value = fields[field]?.replace(/<[^>]+>/g, "").trim();
      const where = `posts[${i}].templateFields.${field}`;
      if (!value) problems.push({ where, message: "está vacío" });
      else if ([...value].length > limit) problems.push({ where, message: `tiene ${[...value].length} caracteres, la plantilla ${post.template} admite ${limit}` });
    }
    if (post.template === "carousel") {
      for (const [page, pageLimits] of Object.entries(CAROUSEL_PAGES)) {
        for (const [field, limit] of Object.entries(pageLimits)) {
          const key = fields[`${page}.${field}`] !== undefined ? `${page}.${field}` : field;
          checkField(fields[key], limit, `posts[${i}].templateFields.${key}`, `carousel-${page}`);
        }
      }
    }
    if (!CAROUSELS.has(post.template!)) return;
    const slideLimits = post.template === "carousel" ? CAROUSEL_SLIDE_LIMITS : SLIDE_LIMITS;
    if (!post.slides?.length) problems.push({ where: `posts[${i}].slides`, message: "un carrusel necesita slides" });
    post.slides?.forEach((sl, k) => {
      for (const [field, limit] of Object.entries(slideLimits) as ["title" | "body", number][]) {
        const where = `posts[${i}].slides[${k}].${field}`;
        if (!sl[field]) problems.push({ where, message: "está vacío" });
        else if (words(sl[field]) > limit) problems.push({ where, message: `tiene ${words(sl[field])} palabras, el carrusel admite ${limit}` });
      }
    });
  });
  return { problems, warnings: [] };
}

// Patterns are written without accents: text is normalised before matching.
const BANNED: { group: string; patterns: RegExp[]; warnOnly?: boolean }[] = [
  {
    group: "apertura de relleno",
    patterns: [
      /en el mundo actual/,
      /en (el|un) (vertiginoso|cambiante) mundo/,
      /en la era digital/,
      /hoy (en dia )?mas que nunca/,
      /en el panorama (actual|digital|empresarial)/,
      /el cielo es el limite/,
    ],
  },
  {
    group: "aviso de importancia",
    patterns: [
      /es importante (destacar|senalar|mencionar|recordar|tener en cuenta)/,
      /cabe (destacar|senalar|mencionar)/,
      /vale la pena (senalar|mencionar|destacar)/,
      /sin duda alguna/,
      /no cabe duda/,
    ],
  },
  { group: "no solo... sino", patterns: [/no (solo|solamente|unicamente)[^.]{0,70}sino (tambien|ademas)/] },
  {
    group: "verbo vacío",
    patterns: [
      /(juega|desempena) un papel/,
      /se (erige|posiciona) como/,
      /transformar la (manera|forma) en que/,
      /(revolucionar|revoluciona) (el|la|los|las)/,
      /adentra(rse|rnos) en/,
      /profundizar en/,
    ],
  },
  {
    group: "marketing genérico",
    patterns: [
      /soluciones (integrales|a medida|innovadoras)/,
      /aliado (estrategico|tecnologico)/,
      /(impulsar|potenciar) el crecimiento/,
      /aprovechar al maximo/,
      /un antes y un despues/,
      // From brand/voice.md.
      /\brobust[oa]s?\b/,
      /\bescalables?\b/,
    ],
  },
  {
    group: "calco del inglés",
    patterns: [/empodera(r|miento|ndo)/, /mejores practicas/, /desbloquear el potencial/, /en terminos de/, /a nivel de (empresa|negocio|organizacion)/],
  },
  // Normal Spanish too: the website guide only warns, and so does this.
  { group: "urgencia vacía", patterns: [/es (crucial|esencial|vital|imperativo|fundamental)/], warnOnly: true },
  { group: "cierre redundante", patterns: [/^\s*(en (conclusion|definitiva|resumen|sintesis))/m] },
];

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

// Fields that are machine data, not copy, are not searched.
const NOT_COPY = /(^|\.)(network|template|postType|linkTarget|kbEntryIds|imagePrompt|slug|filename|role|internalLinks)(\[|$|\.)/;

export function checkBannedPhrases(output: unknown): CheckResult {
  const problems: Problem[] = [];
  const warnings: Problem[] = [];
  for (const [path, value] of strings(output)) {
    if (NOT_COPY.test(path)) continue;
    const text = plain(value);
    for (const { group, patterns, warnOnly } of BANNED) {
      const hit = patterns.map((p) => text.match(p)).find(Boolean);
      if (hit) (warnOnly ? warnings : problems).push({ where: path, message: `muletilla (${group}): "${hit[0].trim()}"` });
    }
  }
  return { problems, warnings };
}

// CTAs that close on WhatsApp, and the one that sends to an article.
const WHATSAPP_CTAS = new Set(["diagnostico", "pregunta-diagnostica"]);
const MENTIONS_LINK = /\b(enlace|link|liga)\b/i;
const RAW_URL = /\bhttps?:\/\/|\bwww\.|\bwa\.me\//i;

/** cta, linkTarget and [ENLACE] agree, and the model wrote no URL of its own (code builds every link). */
export function checkLinkConsistency(output: unknown): CheckResult {
  const problems: Problem[] = [];
  const posts = (output as { posts?: unknown }).posts;
  if (!Array.isArray(posts)) return { problems, warnings: [] };
  type Post = { cta?: string; linkTarget?: string; firstComment?: string };
  posts.forEach((p: Post, i) => {
    const at = (f: string) => `posts[${i}].${f}`;
    if (p.cta && WHATSAPP_CTAS.has(p.cta) && !isWhatsappTarget(p.linkTarget)) {
      problems.push({ where: at("linkTarget"), message: `el cta "${p.cta}" cierra por WhatsApp pero el enlace va al sitio (${p.linkTarget})` });
    }
    if (p.cta === "articulo" && isWhatsappTarget(p.linkTarget)) {
      problems.push({ where: at("linkTarget"), message: 'el cta "articulo" necesita la ruta del artículo en linkTarget' });
    }
    if (p.firstComment && MENTIONS_LINK.test(p.firstComment) && !p.firstComment.includes(LINK_MARKER)) {
      problems.push({ where: at("firstComment"), message: `habla de un enlace pero no lleva ${LINK_MARKER}` });
    }
  });
  problems.push(...checkWrittenUrls(output).problems);
  return { problems, warnings: [] };
}

/** The model wrote no URL in anything sent as copy or printed on an image: text, firstComment, altText, slides, templateFields. */
export function checkWrittenUrls(output: unknown): CheckResult {
  const problems: Problem[] = [];
  const posts = (output as { posts?: unknown }).posts;
  if (!Array.isArray(posts)) return { problems, warnings: [] };
  posts.forEach((p: Record<string, unknown>, i) => {
    const copy = strings({ text: p.text, firstComment: p.firstComment, altText: p.altText, slides: p.slides, templateFields: p.templateFields });
    for (const [f, value] of copy) {
      if (RAW_URL.test(value)) problems.push({ where: `posts[${i}].${f}`, message: `trae una URL escrita: los enlaces los pone el sistema con ${LINK_MARKER}` });
    }
  });
  return { problems, warnings: [] };
}

// Internal links an article may write: a post or a pillar page, with the trailing slash.
const INTERNAL_LINK = /^\/(blog|servicios)\/[a-z0-9-]+\/(#[a-z0-9-]*)?$/;
const MD_TARGET = /\]\(\s*<?([^)\s>]+)/g;
const BARE_URL = /\bhttps?:\/\/[^\s)<>"'\]]+|\bwww\.[^\s)<>"'\]]+|\bwa\.me\/[^\s)<>"'\]]*/gi;
// An opening or closing tag, or a comment: Astro renders raw HTML in markdown as-is.
const RAW_HTML = /<\/?[a-z][a-z0-9-]*(\s[^<>]*)?\/?>|<!--/i;
const trimUrl = (u: string) => u.replace(/[.,;:!?]+$/, "");

/** Absolute URLs inside free text (cited facts, the brief's Fuentes). */
export const urlsIn = (text: string) => new Set((text.match(BARE_URL) ?? []).map(trimUrl));

/**
 * Article links: only /blog/<slug>/ and /servicios/<pilar>/, the article's own images (../../assets/<filename>),
 * and absolute URLs listed in `allowed` (cited facts and the brief's Fuentes). No raw HTML in the body.
 */
export function checkArticleLinks(output: unknown, allowed: Set<string>): CheckResult {
  const problems: Problem[] = [];
  const a = output as { body?: string; frontmatter?: Record<string, unknown>; images?: { filename: string }[] };
  const images = new Set((a.images ?? []).map((im) => `../../assets/${im.filename}`));
  const ok = (u: string) => INTERNAL_LINK.test(u) || images.has(u) || allowed.has(trimUrl(u));
  const body = a.body ?? "";
  const targets = [...[...body.matchAll(MD_TARGET)].map((m) => m[1]!), ...(body.match(BARE_URL) ?? [])];
  for (const u of new Set(targets)) {
    if (!ok(u)) problems.push({ where: "body", message: `enlace no permitido: "${u}" (solo /blog/<slug>/, /servicios/<pilar>/ o una URL de los datos citados o de las Fuentes del brief)` });
  }
  const html = body.match(RAW_HTML);
  if (html) problems.push({ where: "body", message: `trae HTML escrito ("${html[0].slice(0, 40)}"): el artículo va en markdown` });
  for (const [where, value] of strings(a.frontmatter ?? {}, "frontmatter")) {
    const isLinkField = /(^|\.)href$/.test(where);
    if ((isLinkField && !ok(value)) || (!isLinkField && RAW_URL.test(value) && !allowed.has(trimUrl(value)))) {
      problems.push({ where, message: `enlace no permitido: "${value}"` });
    }
  }
  return { problems, warnings: [] };
}

type Claim = { text: string; kbEntryIds: string[] };

/** Claims anywhere in an output: top-level `claims` and `posts[].claims`. */
export function claimsOf(output: unknown): Claim[] {
  const o = output as { claims?: Claim[]; posts?: { claims?: Claim[] }[] };
  return [...(o.claims ?? []), ...(o.posts ?? []).flatMap((p) => p.claims ?? [])];
}

/**
 * Guardrail 2: every cited id exists, is confirmed and belongs to this tenant.
 * `entries` is what the knowledge base returned for the cited ids; it is not trusted to be filtered.
 */
export const BRIEF_ID = "brief";

export function checkCitations(output: unknown, entries: KbEntry[], tenantId: string, opts: { allowBrief?: boolean; now?: Date } = {}): CheckResult {
  const problems: Problem[] = [];
  const byId = new Map(entries.map((e) => [e.id, e]));
  claimsOf(output).forEach((c, i) => {
    const where = `afirmación ${i + 1}`;
    if (c.kbEntryIds.length === 0) problems.push({ where, message: `sin fuente: "${c.text}"` });
    for (const id of c.kbEntryIds) {
      // The reserved id "brief" cites the job's own brief, accepted only where the input is a brief.
      if (id === BRIEF_ID && opts.allowBrief) continue;
      const e = byId.get(id);
      if (!e || e.tenantId !== tenantId) problems.push({ where, message: `cita "${id}", que no existe en la base de este cliente` });
      else if (e.status !== "confirmed") problems.push({ where, message: `cita "${id}", que no está confirmada` });
      else {
        const stale = staleReason(e, opts.now);
        if (stale) problems.push({ where, message: `cita "${id}", que hay que reconfirmar: ${stale}` });
      }
    }
  });
  return { problems, warnings: [] };
}

const DAY = 86_400_000;

/**
 * Facts freshness (CLAUDE.md rule 3): a price older than 90 days or a legal fact older than 180 days
 * needs reconfirming before use. Returns the reason an entry is stale, or null.
 */
export function staleReason(e: KbEntry, now = new Date()): string | null {
  if (e.kind !== "price" && e.kind !== "legal") return null;
  if (!e.confirmedAt) return "sin fecha de confirmación";
  const days = (now.getTime() - new Date(e.confirmedAt).getTime()) / DAY;
  const max = e.kind === "price" ? 90 : 180;
  return days > max ? `confirmado hace ${Math.floor(days)} días (máximo ${max})` : null;
}
