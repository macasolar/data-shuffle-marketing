import { describe, expect, test } from "vitest";
import { crawlSite, findings, profileOf, readPage, relevantLinks } from "../../src/connectors/audit/crawl.js";
import type { FetchedPage } from "../../src/connectors/safe-fetch.js";

const page = (url: string, text: string, contentType = "text/html"): FetchedPage => ({ url, status: 200, contentType, text, truncated: false });

const HOME = `<html><head><title>La Espiga</title><meta property="og:image" content="https://laespiga.example/og.jpg"></head><body>
<nav><a href="/">Inicio</a><a href="/nosotros/">Quiénes somos</a><a href="/servicios">Servicios</a><a href="/servicios/pasteles/bodas">Bodas</a>
<a href="/blog/receta-pan">Receta</a><a href="/contacto">Escríbenos</a><a href="/menu.pdf">Menú PDF</a><a href="https://otro.example/contacto">Otro</a>
<a href="/politica-de-privacidad">Privacidad</a></nav>
<h1>Pan de masa madre</h1><p>Horneamos todos los días desde las 6 am.</p>
<footer><a href="https://www.facebook.com/sharer/sharer.php?u=x">Compartir</a><a href="https://www.facebook.com/laespigapa">Facebook</a>
<a href="https://instagram.com/laespiga.pa/">IG</a><a href="https://www.instagram.com/p/abc123/">post</a>
<a href="https://wa.me/50760000000">WhatsApp</a><a href="tel:+507 222-3333">Llamar</a><a href="mailto:Hola@LaEspiga.example?subject=hi">Correo</a><a href="mailto:">vacío</a></footer>
</body></html>`;

describe("site crawl", () => {
  test("picks the relevant same-site subpages, shortest first, and skips files, blogs and other sites", () => {
    expect(relevantLinks(HOME, "https://laespiga.example/")).toEqual([
      { url: "https://laespiga.example/contacto", kind: "contact" },
      { url: "https://laespiga.example/nosotros", kind: "about" },
      { url: "https://laespiga.example/servicios", kind: "offer" },
      { url: "https://laespiga.example/servicios/pasteles/bodas", kind: "offer" },
      { url: "https://laespiga.example/politica-de-privacidad", kind: "privacy" },
    ]);
  });

  test("a profile link is reduced to the profile; share buttons and posts are not profiles", () => {
    expect(profileOf("https://www.facebook.com/laespigapa?ref=x")).toEqual({ network: "facebook", url: "https://facebook.com/laespigapa", handle: "laespigapa" });
    expect(profileOf("https://www.facebook.com/sharer/sharer.php?u=x")).toBeNull();
    expect(profileOf("https://www.instagram.com/p/abc/")).toBeNull();
    expect(profileOf("https://pa.linkedin.com/company/la-espiga/")).toMatchObject({ network: "linkedin", handle: "la-espiga" });
    expect(profileOf("https://www.tiktok.com/@laespiga")).toMatchObject({ network: "tiktok", handle: "laespiga" });
    expect(profileOf("https://twitter.com/laespiga")).toEqual({ network: "x", url: "https://x.com/laespiga", handle: "laespiga" });
    expect(profileOf("https://twitter.com/intent/tweet?text=x")).toBeNull();
    expect(profileOf("https://www.youtube.com/watch?v=1")).toBeNull();
    expect(profileOf("https://www.youtube.com/@laespiga")).toMatchObject({ network: "youtube", handle: "@laespiga" });
  });

  test("findings: first profile per network, emails, phones, WhatsApp and the share image", () => {
    expect(findings([{ html: HOME, url: "https://laespiga.example/" }])).toEqual({
      social: { facebook: { url: "https://facebook.com/laespigapa", handle: "laespigapa" }, instagram: { url: "https://instagram.com/laespiga.pa", handle: "laespiga.pa" } },
      emails: ["hola@laespiga.example"],
      phones: ["+5072223333"],
      whatsapp: ["50760000000"],
      ogImage: "https://laespiga.example/og.jpg",
    });
  });

  test("a page keeps its headings and main text, without the menu and footer", () => {
    const p = readPage(HOME, "https://laespiga.example/", "home");
    expect(p).toMatchObject({ title: "La Espiga", headings: ["Pan de masa madre"] });
    expect(p.text).toContain("Horneamos todos los días");
    expect(p.text).not.toContain("Quiénes somos");
  });

  test("fetches the subpages, skips failures and pages that left the site, reads each URL once", async () => {
    const fetched: string[] = [];
    const data = await crawlSite(async (url) => {
      fetched.push(url);
      if (url.endsWith("/contacto")) return page(url, "<title>Contacto</title><a href='https://www.tiktok.com/@laespiga'>TikTok</a>");
      if (url.endsWith("/nosotros")) throw new Error("timeout");
      if (url.endsWith("/servicios")) return page("https://otro.example/", "<title>Fuera</title>");
      if (url.endsWith("/bodas")) return page("https://laespiga.example/contacto", "<title>Contacto</title>");
      return page(url, "%PDF", "application/pdf");
    }, page("https://laespiga.example/", HOME));
    expect(fetched).toHaveLength(5);
    expect(data.pages.map((p) => [p.kind, p.url])).toEqual([
      ["home", "https://laespiga.example/"],
      ["contact", "https://laespiga.example/contacto"],
    ]);
    expect(data.social.tiktok).toEqual({ url: "https://tiktok.com/@laespiga", handle: "laespiga" });
  });
});
