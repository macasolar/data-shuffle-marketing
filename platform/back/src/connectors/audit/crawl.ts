// A glimpse of a business website, without AI: the home page plus its few most relevant subpages (about,
// services, contact, prices, FAQ, privacy, terms), one level deep. It returns each page's text, kept for
// a later AI step, and what the pages say outright: social profiles, emails, phones, WhatsApp numbers.
// Input is untrusted HTML; nothing here runs it (regexes only) and every string is clipped.
import { htmlToText, type FetchedPage } from "../safe-fetch.js";
import type { RawFetch } from "./sources.js";
import { whatsappDigits } from "./signals.js";

export const MAX_SUBPAGES = 7;
const PAGE_TEXT = 5_000;

export type PageKind = "home" | "about" | "offer" | "contact" | "pricing" | "faq" | "privacy" | "terms";
export type CrawledPage = { url: string; kind: PageKind; title: string; description: string; headings: string[]; text: string };
export type SocialProfile = { url: string; handle: string };
export type SiteFindings = {
  pages: CrawledPage[];
  social: Record<string, SocialProfile>;
  emails: string[];
  phones: string[];
  whatsapp: string[];
  ogImage?: string;
};

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
const attr = (tag: string, name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag)?.slice(1).find((v) => v !== undefined);
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/").replace(/&#47;/g, "/");

/** Every <a href> with its visible text, resolved against the page URL; unparseable ones are dropped. */
export function pageLinks(html: string, pageUrl: string): { href: string; text: string }[] {
  const out: { href: string; text: string }[] = [];
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const raw = attr(m[1]!, "href");
    if (!raw) continue;
    try {
      out.push({ href: new URL(decode(raw.trim()), pageUrl).toString(), text: clip(htmlToText(m[2]!), 80) });
    } catch {
      // not a URL
    }
  }
  return out;
}

const KINDS: [Exclude<PageKind, "home">, RegExp][] = [
  ["contact", /contact|contacto|ubicaci|sucursal|location|donde-estamos|encuentranos/i],
  ["about", /nosotros|quienes|qui%C3%A9nes|about|acerca|empresa|historia|equipo|team/i],
  ["offer", /servicio|service|producto|product|soluciones|solutions|menu|men%C3%BA|carta|catalogo|cat%C3%A1logo|tienda|shop|tratamiento/i],
  ["pricing", /precio|pricing|tarifa|planes|plans|cotiza/i],
  ["faq", /faq|preguntas|frecuentes/i],
  ["privacy", /privacidad|privacy/i],
  ["terms", /terminos|t%C3%A9rminos|terms|condiciones/i],
];
/** Per kind, how many pages to read: two of what the business offers, one of the rest. */
const PER_KIND: Record<string, number> = { offer: 2 };

const sameSite = (a: URL, b: URL) => a.hostname.replace(/^www\./, "") === b.hostname.replace(/^www\./, "");
const SKIP = /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3|docx?|xlsx?|pptx?)$/i;

/** The subpages worth a look, most relevant first: same site, matched by path or link text, shortest path wins. */
export function relevantLinks(html: string, pageUrl: string, max = MAX_SUBPAGES): { url: string; kind: PageKind }[] {
  const home = new URL(pageUrl);
  const seen = new Set([home.origin + home.pathname.replace(/\/$/, "")]);
  const byKind = new Map<PageKind, { url: string; depth: number }[]>();
  for (const { href, text } of pageLinks(html, pageUrl)) {
    const u = new URL(href);
    if (!/^https?:$/.test(u.protocol) || !sameSite(u, home) || SKIP.test(u.pathname)) continue;
    const key = u.origin + u.pathname.replace(/\/$/, "");
    if (seen.has(key)) continue;
    const kind = KINDS.find(([, re]) => re.test(u.pathname) || re.test(text))?.[0];
    if (!kind) continue;
    seen.add(key);
    byKind.set(kind, [...(byKind.get(kind) ?? []), { url: key, depth: u.pathname.split("/").filter(Boolean).length }]);
  }
  const out: { url: string; kind: PageKind }[] = [];
  for (const [kind] of KINDS) {
    const best = (byKind.get(kind) ?? []).sort((a, b) => a.depth - b.depth).slice(0, PER_KIND[kind] ?? 1);
    out.push(...best.map((b) => ({ url: b.url, kind })));
  }
  return out.slice(0, max);
}

/** A social profile link reduced to the profile itself; share buttons, posts and videos are not profiles. */
export function profileOf(href: string): { network: string; url: string; handle: string } | null {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|mobile|[a-z]{2}(-[a-z]{2})?)\./i, "").toLowerCase();
  const parts = u.pathname.split("/").filter(Boolean);
  const [a, b] = parts;
  const out = (network: string, path: string, handle: string) => ({ network, url: `https://${host}/${path}`, handle });
  if (!a) return null;
  if (host === "facebook.com" || host === "fb.com") {
    if (a === "profile.php" && u.searchParams.get("id")) return out("facebook", `profile.php?id=${u.searchParams.get("id")}`, u.searchParams.get("id")!);
    return /^(sharer|share|dialog|plugins|tr|login|l\.php|hashtag|groups|events|watch|photo|story\.php|permalink\.php)/i.test(a) ? null : out("facebook", a, a);
  }
  if (host === "instagram.com") return /^(p|reel|reels|explore|stories|accounts|share|tv)$/i.test(a) ? null : out("instagram", a, a);
  if (host === "linkedin.com") return /^(company|school|showcase|in)$/i.test(a) && b ? out("linkedin", `${a}/${b}`, b) : null;
  if (host === "tiktok.com") return a.startsWith("@") ? out("tiktok", a, a.slice(1)) : null;
  if (host === "youtube.com") {
    if (a.startsWith("@")) return out("youtube", a, a);
    return /^(channel|c|user)$/i.test(a) && b ? out("youtube", `${a}/${b}`, b) : null;
  }
  if (host === "x.com" || host === "twitter.com") {
    return /^(intent|share|home|hashtag|search|i|status)$/i.test(a) || parts.length > 1 ? null : { network: "x", url: `https://x.com/${a}`, handle: a };
  }
  if (host === "threads.net" || host === "threads.com") return a.startsWith("@") ? out("threads", a, a.slice(1)) : null;
  if (host === "pinterest.com") return /^(pin|search|ideas)$/i.test(a) ? null : out("pinterest", a, a);
  return null;
}

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}/gi;
const NOT_EMAIL = /\.(png|jpe?g|gif|webp|svg)$|@\dx\.|example\.|sentry|wixpress/i;

/** Title, description, headings and main text of one page (menus, header and footer dropped from the text). */
export function readPage(html: string, url: string, kind: PageKind): CrawledPage {
  const meta = (n: string) => attr(/<meta\b[^>]*\bname\s*=\s*["']?description["']?[^>]*>/i.exec(html)?.[0] ?? "", n);
  const body = html.replace(/<(nav|header|footer|aside)\b[\s\S]*?<\/\1>/gi, " ");
  return {
    url,
    kind,
    title: clip(htmlToText(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? ""), 200),
    description: clip(htmlToText(meta("content") ?? ""), 400),
    headings: [...html.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map((m) => clip(htmlToText(m[1]!), 160)).filter(Boolean).slice(0, 15),
    text: clip(htmlToText(body), PAGE_TEXT),
  };
}

/** What all pages say together: the first profile per network, emails, phones, WhatsApp numbers. */
export function findings(pages: { html: string; url: string }[]): Omit<SiteFindings, "pages"> {
  const social: Record<string, SocialProfile> = {};
  const emails = new Set<string>();
  const phones = new Set<string>();
  const whatsapp = new Set<string>();
  for (const { html, url } of pages) {
    for (const { href } of pageLinks(html, url)) {
      const p = profileOf(href);
      if (p && !social[p.network]) social[p.network] = { url: p.url, handle: p.handle };
      if (/^mailto:/i.test(href)) emails.add(decodeURIComponent(href.slice(7).split("?")[0]!).toLowerCase());
      if (/^tel:/i.test(href)) phones.add(decodeURIComponent(href.slice(4)).replace(/[^\d+]/g, ""));
      const wa = whatsappDigits(href);
      if (wa) whatsapp.add(wa);
    }
    for (const m of htmlToText(html).matchAll(EMAIL)) emails.add(m[0].toLowerCase());
  }
  const ogImage = attr(/<meta\b[^>]*property\s*=\s*["']?og:image["']?[^>]*>/i.exec(pages[0]?.html ?? "")?.[0] ?? "", "content");
  return {
    social,
    emails: [...emails].filter((e) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e) && !NOT_EMAIL.test(e) && e.length <= 120).slice(0, 5),
    phones: [...phones].filter((p) => p.replace(/\D/g, "").length >= 7).slice(0, 5),
    whatsapp: [...whatsapp].slice(0, 3),
    ...(ogImage ? { ogImage: clip(decode(ogImage), 400) } : {}),
  };
}

/** The home page (already fetched) plus its relevant subpages, fetched in parallel; a page that fails is skipped. */
export async function crawlSite(fetchRaw: RawFetch, home: FetchedPage): Promise<SiteFindings> {
  const homeUrl = new URL(home.url);
  const links = relevantLinks(home.text, home.url);
  const subpages = await Promise.all(
    links.map(async ({ url, kind }) => {
      try {
        const r = await fetchRaw(url, { maxBytes: 1_000_000, timeoutMs: 8_000, deadlineMs: 12_000 });
        return r.status === 200 && /html/i.test(r.contentType) && sameSite(new URL(r.url), homeUrl) ? { html: r.text, url: r.url, kind } : null;
      } catch {
        return null;
      }
    }),
  );
  // Two links can land on the same page after redirects; each URL is read once.
  const all = [{ html: home.text, url: home.url, kind: "home" as const }, ...subpages.filter((p) => p !== null)].filter(
    (p, i, list) => list.findIndex((q) => q.url === p.url) === i,
  );
  return { pages: all.map((p) => readPage(p.html, p.url, p.kind)), ...findings(all) };
}
