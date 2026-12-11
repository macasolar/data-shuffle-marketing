// Pure parsers for the presence audit: homepage HTML, robots.txt, sitemap, DNS answers, PageSpeed JSON.
// Input is untrusted text from someone else's server. Nothing here runs it: regexes and JSON.parse only,
// and every string handed on is stripped to text and clipped.
import { htmlToText } from "../safe-fetch.js";

const clip = (s: string | undefined, n = 300) => (s === undefined ? undefined : s.length > n ? `${s.slice(0, n)}...` : s);
const text = (html: string | undefined, n = 300) => (html === undefined ? undefined : clip(htmlToText(html), n));

/** Attributes of one start tag, names lowercased. */
function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    out[m[1]!.toLowerCase()] ??= m[2] ?? m[3] ?? m[4] ?? "";
  }
  return out;
}

const tags = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((m) => attrs(m[0]));

const ANALYTICS: [string, RegExp][] = [
  ["google-analytics-4", /googletagmanager\.com\/gtag\/js\?id=G-|["']G-[A-Z0-9]{6,}["']/],
  ["google-tag-manager", /googletagmanager\.com\/gtm\.js|["']GTM-[A-Z0-9]{4,}["']/],
  ["meta-pixel", /connect\.facebook\.net\/[^"']*fbevents\.js|\bfbq\(\s*["']init/],
  ["tiktok-pixel", /analytics\.tiktok\.com/],
  ["linkedin-insight", /snap\.licdn\.com|_linkedin_partner_id/],
  ["microsoft-clarity", /clarity\.ms\/tag/],
  ["hotjar", /static\.hotjar\.com/],
  ["plausible", /plausible\.io\/js/],
  ["cloudflare-web-analytics", /static\.cloudflareinsights\.com/],
];

const FORM_SERVICES = /docs\.google\.com\/forms|forms\.gle|hsforms\.(?:com|net)|typeform\.com|jotform\.com|tally\.so|formspree\.io|wufoo\.com/i;
const SOCIAL = /^https?:\/\/(?:[a-z0-9-]+\.)?(facebook\.com|instagram\.com|linkedin\.com|tiktok\.com|youtube\.com|x\.com|twitter\.com)\//i;

/** Digits of a WhatsApp link (wa.me/<n>, ...send?phone=<n>): null if not a WhatsApp link, "" if it carries no number. */
export function whatsappDigits(href: string): string | null {
  if (!/wa\.me\/|whatsapp\.com\/send|whatsapp:\/\//i.test(href)) return null;
  const m = /wa\.me\/\+?(\d+)|[?&]phone=\+?(\d+)/i.exec(href);
  return m ? (m[1] ?? m[2])! : "";
}

/** Same number when one ends with the other (a link with or without the country code). */
const sameNumber = (a: string, b: string) => a.length >= 7 && b.length >= 7 && (a.endsWith(b) || b.endsWith(a));

/** Types, names and phones from JSON-LD blocks, @graph included. */
function structuredData(html: string) {
  const types = new Set<string>();
  const names = new Set<string>();
  const phones = new Set<string>();
  let invalid = 0;
  const walk = (v: unknown, depth: number) => {
    if (depth > 6 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    const o = v as Record<string, unknown>;
    for (const t of [o["@type"]].flat()) if (typeof t === "string") types.add(clip(t, 60)!);
    if (typeof o.telephone === "string") phones.add(clip(o.telephone, 40)!);
    if (typeof o.name === "string" && o["@type"]) names.add(clip(o.name, 120)!);
    for (const x of Object.values(o)) if (x && typeof x === "object") walk(x, depth + 1);
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      walk(JSON.parse(m[1]!), 0);
    } catch {
      invalid++;
    }
  }
  return { types: [...types].slice(0, 20), names: [...names].slice(0, 5), telephones: [...phones].slice(0, 5), invalidBlocks: invalid };
}

export type HomepageSignals = ReturnType<typeof homepageSignals>;

/** What the homepage says about SEO, sharing, contact and measurement. `whatsapp` is the number the business gave, if any. */
export function homepageSignals(html: string, pageUrl: string, whatsapp?: string) {
  const metas = tags(html, "meta");
  const meta = (key: string) => metas.find((m) => (m.name ?? m.property ?? "").toLowerCase() === key)?.content;
  const links = tags(html, "link");
  const rel = (r: string) => links.find((l) => (l.rel ?? "").toLowerCase().split(/\s+/).includes(r))?.href;
  const hrefs = tags(html, "a").map((a) => a.href ?? "").filter(Boolean);
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => text(m[1], 200)!);

  const waLinks = hrefs.map(whatsappDigits).filter((d): d is string => d !== null);
  const given = (whatsapp ?? "").replace(/\D/g, "");
  const forms = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gi)].map((m) => m[0]);
  const contactForm = forms.some((f) => /<textarea\b|type\s*=\s*["']?(?:email|tel)\b/i.test(f));
  const embeddedForm = FORM_SERVICES.test(html);

  let host = "";
  try {
    host = new URL(pageUrl).host;
  } catch {
    // keeps host empty: internal links are then not counted
  }
  const internal = hrefs.filter((h) => h.startsWith("/") || (host && h.includes(`//${host}`))).length;

  return {
    lang: clip(attrs(/<html\b[^>]*>/i.exec(html)?.[0] ?? "").lang, 20),
    title: text(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]),
    metaDescription: clip(meta("description")),
    h1: { count: h1s.length, first: h1s[0] },
    canonical: clip(rel("canonical")),
    viewport: clip(meta("viewport"), 120),
    robotsMeta: clip(meta("robots"), 120),
    openGraph: { title: clip(meta("og:title")), description: clip(meta("og:description")), image: clip(meta("og:image")) },
    structuredData: structuredData(html),
    whatsapp: {
      linkCount: waLinks.length,
      numbers: [...new Set(waLinks.filter(Boolean))].slice(0, 5),
      matchesGivenNumber: given ? waLinks.some((d) => sameNumber(d, given)) : null,
    },
    contactForm: contactForm || embeddedForm,
    contactFormKind: contactForm ? "html" : embeddedForm ? "embedded-service" : null,
    telLinks: hrefs.filter((h) => /^tel:/i.test(h)).length,
    mailtoLinks: hrefs.filter((h) => /^mailto:/i.test(h)).length,
    analytics: ANALYTICS.filter(([, re]) => re.test(html)).map(([n]) => n),
    socialProfiles: [...new Set(hrefs.filter((h) => SOCIAL.test(h)).map((h) => clip(h, 200)!))].slice(0, 10),
    internalLinks: internal,
    images: { count: tags(html, "img").length, withoutAlt: tags(html, "img").filter((i) => !("alt" in i)).length },
    textSample: clip(htmlToText(html), 1500),
  };
}

/** robots.txt: sitemap lines, whether it blocks everything for every crawler, and which named crawlers are blocked entirely. */
export function robotsSignals(body: string) {
  const sitemaps: string[] = [];
  const blocked = new Set<string>();
  let agents: string[] = [];
  let inRules = false;
  let disallowAll = false;
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const i = line.indexOf(":");
    if (i < 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (key === "user-agent") {
      if (inRules) [agents, inRules] = [[], false];
      agents.push(value);
    } else if (key === "disallow" || key === "allow") {
      inRules = true;
      if (key === "disallow" && value === "/") {
        if (agents.includes("*")) disallowAll = true;
        for (const a of agents) if (a !== "*" && blocked.size < 50) blocked.add(clip(a.toLowerCase(), 60)!);
      }
    } else if (key === "sitemap" && sitemaps.length < 10) {
      sitemaps.push(clip(value, 300)!);
    }
  }
  return { sitemaps, disallowAll, blockedAgents: [...blocked] };
}

export function sitemapSignals(body: string) {
  const kind = /<sitemapindex\b/i.test(body) ? "index" : /<urlset\b/i.test(body) ? "urlset" : null;
  return { valid: kind !== null, kind, locCount: (body.match(/<loc>/gi) ?? []).length };
}

// ---------- DNS ----------

export function spfSignals(txt: string[][]) {
  const records = txt.map((chunks) => chunks.join("")).filter((r) => /^v=spf1\b/i.test(r));
  const all = records[0] ? /(?:^|\s)([-~?+]?)all\b/i.exec(records[0]) : null;
  return {
    present: records.length > 0,
    multiple: records.length > 1, // more than one SPF record is itself an error (RFC 7208)
    record: clip(records[0], 500),
    allQualifier: all ? all[1] || "+" : null,
  };
}

export function dmarcSignals(txt: string[][]) {
  const records = txt.map((chunks) => chunks.join("")).filter((r) => /^v=DMARC1\b/i.test(r));
  const tag = (t: string) => (records[0] ? new RegExp(`(?:^|;)\\s*${t}\\s*=\\s*([^;]+)`, "i").exec(records[0])?.[1]?.trim() : undefined);
  return { present: records.length > 0, record: clip(records[0], 500), policy: tag("p") ?? null, reports: Boolean(tag("rua")) };
}

export function mxSignals(mx: { exchange: string; priority: number }[]) {
  const sorted = [...mx].sort((a, b) => a.priority - b.priority).slice(0, 10);
  return { present: sorted.length > 0, exchanges: sorted.map((m) => ({ exchange: clip(m.exchange, 120)!, priority: m.priority })) };
}

// ---------- PageSpeed Insights ----------

const CATEGORIES = ["performance", "seo", "accessibility", "best-practices"] as const;
const FIELD_METRICS = ["LARGEST_CONTENTFUL_PAINT_MS", "INTERACTION_TO_NEXT_PAINT", "CUMULATIVE_LAYOUT_SHIFT_SCORE", "FIRST_CONTENTFUL_PAINT_MS"] as const;
const LAB_AUDITS = ["largest-contentful-paint", "first-contentful-paint", "total-blocking-time", "cumulative-layout-shift", "speed-index"] as const;

// TODO(verify): field names against https://developers.google.com/speed/docs/insights/rest/v5/pagespeedapi/runpagespeed
// (lighthouseResult.categories.*.score 0-1, loadingExperience.metrics.*.{percentile,category}, audits.*.displayValue).
// Every read is defensive: a missing field becomes null rather than an error.
export function pagespeedSignals(json: unknown) {
  const j = (json ?? {}) as {
    error?: { message?: string };
    loadingExperience?: { overall_category?: string; metrics?: Record<string, { percentile?: number; category?: string }> };
    lighthouseResult?: {
      categories?: Record<string, { score?: number | null }>;
      audits?: Record<string, { title?: string; score?: number | null; displayValue?: string; details?: { type?: string } }>;
    };
  };
  if (j.error) return { error: clip(j.error.message ?? "PageSpeed error", 300) };
  const lr = j.lighthouseResult ?? {};
  const score = (k: string) => {
    const s = lr.categories?.[k]?.score;
    return typeof s === "number" ? Math.round(s * 100) : null;
  };
  const le = j.loadingExperience;
  return {
    scores: Object.fromEntries(CATEGORIES.map((k) => [k, score(k)])),
    fieldData: le?.metrics
      ? {
          overall: le.overall_category ?? null,
          metrics: Object.fromEntries(FIELD_METRICS.map((k) => [k, le.metrics?.[k] ? { percentile: le.metrics[k].percentile ?? null, category: le.metrics[k].category ?? null } : null])),
        }
      : null, // too little real-user traffic for Chrome's field data
    lab: Object.fromEntries(LAB_AUDITS.map((k) => [k, clip(lr.audits?.[k]?.displayValue, 40) ?? null])),
    opportunities: Object.values(lr.audits ?? {})
      .filter((a) => a.details?.type === "opportunity" && typeof a.score === "number" && a.score < 0.9)
      .slice(0, 10)
      .map((a) => clip(a.title, 160)),
  };
}
