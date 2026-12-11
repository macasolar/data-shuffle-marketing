// What a quick site audit says about the online presence guide's tasks: one verdict per task id the
// audit can judge, in Spanish (the portal shows it as is). A source that failed gives no verdict.
import type { AuditDatum } from "../types.js";

export type PresenceCheck = { ok: boolean; detail: string };

/** Crawlers that decide whether a site shows in search and AI answers (training crawlers are left out on purpose). */
const SEARCH_CRAWLERS = ["googlebot", "bingbot", "oai-searchbot", "perplexitybot"];

type Any = Record<string, unknown> & { error?: string };

export function presenceChecks(data: AuditDatum[]): { checks: Record<string, PresenceCheck>; social: string[] } {
  const of = (source: string) => {
    const d = data.find((x) => x.source === source)?.data as Any | undefined;
    return d && !d.error ? d : undefined;
  };
  const checks: Record<string, PresenceCheck> = {};
  const set = (id: string, ok: boolean, yes: string, no: string) => (checks[id] = { ok, detail: ok ? yes : no });

  const home = of("site.homepage") as
    | (Any & {
        status?: number;
        title?: string;
        metaDescription?: string;
        viewport?: string;
        openGraph?: { title?: string; image?: string };
        structuredData?: { types?: string[] };
        analytics?: string[];
        telLinks?: number;
        mailtoLinks?: number;
        contactForm?: boolean;
        whatsapp?: { linkCount?: number };
        socialProfiles?: string[];
      })
    | undefined;
  const tlsInfo = of("site.tls") as (Any & { authorized?: boolean; daysLeft?: number | null }) | undefined;
  const redirect = of("site.https-redirect") as (Any & { redirectsToHttps?: boolean }) | undefined;
  const robots = of("site.robots") as (Any & { status?: number; disallowAll?: boolean; blockedAgents?: string[] }) | undefined;
  const sitemap = of("site.sitemap") as (Any & { valid?: boolean; locCount?: number }) | undefined;
  const spf = of("dns.spf") as (Any & { present?: boolean; multiple?: boolean }) | undefined;
  const dmarc = of("dns.dmarc") as (Any & { present?: boolean; policy?: string | null }) | undefined;
  const mx = of("dns.mx") as (Any & { present?: boolean }) | undefined;

  if (tlsInfo && redirect) {
    set(
      "hosting-https",
      tlsInfo.authorized === true && redirect.redirectsToHttps === true,
      `HTTPS válido${tlsInfo.daysLeft != null ? `, el certificado vence en ${tlsInfo.daysLeft} días` : ""}.`,
      tlsInfo.authorized ? "El sitio no redirige de http a https." : "El certificado HTTPS no es válido.",
    );
  }
  if (home && home.status === 200) {
    set("diseno-movil", Boolean(home.viewport), "La página declara el ancho para celulares (viewport).", "Falta la etiqueta viewport: no se adapta a celulares.");
    set("titulos-meta", Boolean(home.title && home.metaDescription), "La portada tiene título y descripción.", home.title ? "Falta la meta descripción en la portada." : "Falta el título de la portada.");
    set("open-graph", Boolean(home.openGraph?.title && home.openGraph?.image), "Tiene título e imagen para compartir (Open Graph).", "Faltan og:title u og:image: los enlaces compartidos salen sin imagen.");
    const types = home.structuredData?.types ?? [];
    const business = types.some((t) => /LocalBusiness|Organization|Store|Restaurant|ProfessionalService|Corporation/i.test(t));
    set("datos-estructurados-negocio", business, `Datos estructurados del negocio: ${types.slice(0, 3).join(", ")}.`, "No hay datos estructurados del negocio (Organization o LocalBusiness).");
    const contact = (home.telLinks ?? 0) + (home.mailtoLinks ?? 0) + (home.whatsapp?.linkCount ?? 0) > 0 || home.contactForm === true;
    set("canales-contacto", contact, "La portada tiene teléfono, WhatsApp, correo o formulario.", "La portada no tiene un contacto directo (teléfono, WhatsApp, correo o formulario).");
    const ga4 = (home.analytics ?? []).includes("google-analytics-4") || (home.analytics ?? []).includes("google-tag-manager");
    set("ga4-propiedad", ga4, "Hay una etiqueta de Google Analytics o Tag Manager.", "No se encontró Google Analytics en la portada.");
  }
  if (robots) {
    const blocked = SEARCH_CRAWLERS.filter((c) => robots.blockedAgents?.includes(c));
    if (robots.status === 200 || robots.status === 404) {
      set("robots-txt", !robots.disallowAll, robots.status === 404 ? "No hay robots.txt: todo se puede rastrear." : "robots.txt no bloquea todo el sitio.", "robots.txt bloquea todo el sitio a todos los buscadores.");
      set(
        "ia-acceso-rastreadores",
        !robots.disallowAll && blocked.length === 0,
        "robots.txt deja entrar a Googlebot, Bingbot, OAI-SearchBot y PerplexityBot.",
        robots.disallowAll ? "robots.txt bloquea a todos los rastreadores." : `robots.txt bloquea a ${blocked.join(", ")}.`,
      );
    }
  }
  if (sitemap) set("sitemap-xml", sitemap.valid === true, `Sitemap válido (${sitemap.locCount ?? 0} URL).`, "No se encontró un sitemap válido.");
  if (mx) set("correo-dominio", mx.present === true, "El dominio recibe correo (MX).", "El dominio no tiene registros MX: no recibe correo.");
  if (spf) set("spf", spf.present === true && !spf.multiple, "Hay un registro SPF.", spf.multiple ? "Hay más de un registro SPF; debe haber uno solo." : "Falta el registro SPF.");
  if (dmarc) set("dmarc", dmarc.present === true, `Hay DMARC (política ${dmarc.policy ?? "sin definir"}).`, "Falta el registro DMARC.");

  return { checks, social: (home?.socialProfiles ?? []).slice(0, 10) };
}
