// Attribution, in code, never by the model: every published link carries UTM tags and the piece's ref.
import { randomInt } from "node:crypto";
import type { TenantSettings } from "../db/schema.js";
import { StepError } from "./types.js";

// No 0/O or 1/I/L: the ref is read aloud or typed back from a WhatsApp message.
const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const newRef = (length = 6) => Array.from({ length }, () => REF_ALPHABET[randomInt(REF_ALPHABET.length)]).join("");

/** Where the text marks the link, and where it marks the piece's ref code. */
export const LINK_MARKER = "[ENLACE]";
export const REF_MARKER = "[REF]";
const DEFAULT_WHATSAPP_MESSAGE = "Hola, vi su publicación y quisiera más información. (ref {ref})";

export function whatsappLink(settings: TenantSettings, ref: string): string {
  const digits = (settings.whatsapp ?? "").replace(/\D/g, "");
  if (!digits) throw new StepError("el cliente no tiene número de WhatsApp en su configuración");
  const template = settings.whatsappMessage ?? DEFAULT_WHATSAPP_MESSAGE;
  const message = template.includes("{ref}") ? template.replaceAll("{ref}", ref) : `${template} (ref ${ref})`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

function allowedHosts(settings: TenantSettings): Set<string> {
  const hosts = new Set((settings.domains ?? []).map((d) => d.toLowerCase()));
  if (settings.siteUrl) hosts.add(new URL(settings.siteUrl).host.toLowerCase());
  return hosts;
}

/**
 * The final URL for a piece's linkTarget: "whatsapp", a path on the tenant's site, or a URL on one
 * of its own domains. Any other host is refused: the model cannot point a post somewhere else.
 */
/** Empty and "whatsapp" both mean a WhatsApp close. */
export const isWhatsappTarget = (t: string | undefined) => !t?.trim() || t.trim().toLowerCase() === "whatsapp";

/** utm_campaign carries the version, so results compare per workflow version. */
export const campaignOf = (workflowId: string, version: number) => `${workflowId}-v${version}`;

export function buildLink(q: { linkTarget: string | undefined; settings: TenantSettings; network: string; campaign: string; ref: string }): string {
  if (isWhatsappTarget(q.linkTarget)) return whatsappLink(q.settings, q.ref);
  const target = q.linkTarget!.trim();
  let url: URL;
  if (target.startsWith("/")) {
    if (!q.settings.siteUrl) throw new StepError("el cliente no tiene siteUrl en su configuración");
    url = new URL(target, q.settings.siteUrl);
  } else {
    try {
      url = new URL(target);
    } catch {
      throw new StepError(`linkTarget no es una ruta ni una URL: "${target}"`);
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new StepError(`linkTarget con protocolo no permitido: "${target}"`);
    if (!allowedHosts(q.settings).has(url.host.toLowerCase())) throw new StepError(`linkTarget fuera de los dominios del cliente: "${url.host}"`);
  }
  url.searchParams.set("utm_source", q.network);
  url.searchParams.set("utm_medium", "social");
  url.searchParams.set("utm_campaign", q.campaign);
  url.searchParams.set("utm_content", q.ref);
  return url.toString();
}

/** Puts the link where the text marks it, or at the end. */
export function placeLink(text: string, url: string): string {
  return text.includes(LINK_MARKER) ? text.replaceAll(LINK_MARKER, url) : `${text.trimEnd()}\n\n${url}`;
}

/**
 * The copy that goes out, with the link and ref built in code. The model never writes a URL.
 * - [ENLACE] becomes the link and [REF] the ref, in the text and in the first comment.
 * - A first comment without [ENLACE] gets no link. With no marker anywhere the link goes at the end of the text.
 * - Instagram text has no clickable links: [ENLACE] becomes the WhatsApp number, and the ref is always shown.
 * - Hashtags come without "#" and are appended.
 */
export function finalCopy(
  post: { network: string; text: string; firstComment?: string; hashtags: string[] },
  q: { link: string; ref: string; settings: TenantSettings },
): { text: string; firstComment?: string } {
  const sub = (s: string, link: string) => s.replaceAll(LINK_MARKER, link).replaceAll(REF_MARKER, q.ref);
  let text: string;
  let firstComment = post.firstComment;
  if (post.network === "instagram") {
    const phone = q.settings.whatsapp?.trim() ?? "";
    text = sub(post.text, phone).trimEnd();
    if (!text.includes(q.ref)) text += phone ? `\n\nWhatsApp ${phone} (ref ${q.ref})` : `\n\n(ref ${q.ref})`;
    if (firstComment) firstComment = sub(firstComment, phone);
  } else {
    const inComment = firstComment?.includes(LINK_MARKER) ?? false;
    text = post.text.includes(LINK_MARKER) || inComment ? sub(post.text, q.link) : placeLink(sub(post.text, q.link), q.link);
    if (firstComment) firstComment = sub(firstComment, q.link);
  }
  const tags = post.hashtags
    .map((h) => h.trim().replace(/^#+/, ""))
    .filter(Boolean)
    .map((h) => `#${h}`)
    .filter((h) => !text.includes(h));
  if (tags.length) text = `${text.trimEnd()}\n\n${tags.join(" ")}`;
  return { text: text.trim(), firstComment: firstComment?.trim() };
}
