import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { safeFetchText, type FetchedPage } from "../../src/connectors/safe-fetch.js";
import { presenceChecks } from "../../src/connectors/audit/checks.js";
import { dmarcSignals, homepageSignals, mxSignals, pagespeedSignals, robotsSignals, sitemapSignals, spfSignals, whatsappDigits } from "../../src/connectors/audit/signals.js";
import { createAuditSources, probeTls, type DnsResolver } from "../../src/connectors/audit/sources.js";

const HTML = readFileSync(new URL("./fixtures/homepage.html", import.meta.url), "utf8");

const page = (url: string, text: string, contentType = "text/html; charset=utf-8", status = 200): FetchedPage => ({ url, status, contentType, text, truncated: false });

const fakeDns: DnsResolver = {
  async resolveTxt(name) {
    if (name === "laespiga.example") return [["v=spf1 include:_spf.google.com ", "~all"], ["google-site-verification=x"]];
    throw Object.assign(new Error("no data"), { code: "ENODATA" });
  },
  async resolveMx() {
    return [
      { exchange: "alt1.aspmx.l.google.com", priority: 5 },
      { exchange: "aspmx.l.google.com", priority: 1 },
    ];
  },
};

describe("audit signals", () => {
  test("homepage HTML becomes stripped, clipped signals", () => {
    const s = homepageSignals(HTML, "https://laespiga.example/", "+507 6000-0000");
    expect(s).toMatchObject({
      lang: "es-PA",
      title: "Panadería La Espiga & Café | Ciudad de Panamá",
      metaDescription: "Pan fresco todos los días en El Cangrejo.",
      h1: { count: 1, first: "Pan fresco cada mañana" },
      canonical: "https://laespiga.example/",
      viewport: "width=device-width, initial-scale=1",
      openGraph: { title: "Panadería La Espiga", image: "https://laespiga.example/og.jpg" },
      whatsapp: { linkCount: 1, numbers: ["50760000000"], matchesGivenNumber: true },
      contactForm: true,
      contactFormKind: "html",
      telLinks: 1,
      socialProfiles: ["https://www.instagram.com/laespiga/"],
      internalLinks: 2,
      images: { count: 2, withoutAlt: 1 },
    });
    expect(s.structuredData).toEqual({ types: ["Bakery", "WebSite"], names: ["Panadería La Espiga", "La Espiga"], telephones: ["+507 6000-0000"], invalidBlocks: 1 });
    expect(s.analytics).toEqual(["google-analytics-4", "meta-pixel"]);
    expect(s.textSample).not.toMatch(/alert|<|color:red/);
    expect(homepageSignals(HTML, "https://laespiga.example/", "+507 6999-9999").whatsapp.matchesGivenNumber).toBe(false);
    expect(homepageSignals("<html></html>", "https://x.example/").whatsapp.matchesGivenNumber).toBeNull();
  });

  test("whatsapp links", () => {
    expect(whatsappDigits("https://wa.me/50761234567")).toBe("50761234567");
    expect(whatsappDigits("https://api.whatsapp.com/send?phone=50761234567&text=hola")).toBe("50761234567");
    expect(whatsappDigits("https://wa.me/message/ABC")).toBe("");
    expect(whatsappDigits("https://example.com")).toBeNull();
  });

  test("robots.txt and sitemaps", () => {
    expect(robotsSignals("User-agent: *\nDisallow: /admin\nSitemap: https://x.example/sitemap-index.xml\n")).toEqual({ sitemaps: ["https://x.example/sitemap-index.xml"], disallowAll: false, blockedAgents: [] });
    expect(robotsSignals("User-agent: Googlebot\nDisallow:\n\nUser-agent: *\nDisallow: /\n").disallowAll).toBe(true);
    expect(robotsSignals("User-agent: BadBot\nDisallow: /\n").disallowAll).toBe(false);
    expect(robotsSignals("User-agent: GPTBot\nUser-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: *\nDisallow: /tmp\n").blockedAgents).toEqual(["gptbot", "oai-searchbot"]);
    expect(sitemapSignals('<?xml version="1.0"?><urlset><url><loc>a</loc></url><url><loc>b</loc></url></urlset>')).toEqual({ valid: true, kind: "urlset", locCount: 2 });
    expect(sitemapSignals("<sitemapindex><sitemap><loc>a</loc></sitemap></sitemapindex>").kind).toBe("index");
    expect(sitemapSignals("<html>404</html>").valid).toBe(false);
  });

  test("DNS answers", () => {
    expect(spfSignals([["v=spf1 include:_spf.google.com ", "~all"], ["other"]])).toMatchObject({ present: true, multiple: false, allQualifier: "~" });
    expect(spfSignals([["v=spf1 -all"], ["v=spf1 +all"]]).multiple).toBe(true);
    expect(spfSignals([]).present).toBe(false);
    expect(dmarcSignals([["v=DMARC1; p=quarantine; rua=mailto:d@x.example"]])).toMatchObject({ present: true, policy: "quarantine", reports: true });
    expect(dmarcSignals([["v=DMARC1; p=none"]])).toMatchObject({ policy: "none", reports: false });
    expect(mxSignals([{ exchange: "b", priority: 10 }, { exchange: "a", priority: 1 }]).exchanges[0]!.exchange).toBe("a");
  });

  test("PageSpeed JSON", () => {
    const s = pagespeedSignals({
      loadingExperience: { overall_category: "AVERAGE", metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 3100, category: "AVERAGE" } } },
      lighthouseResult: {
        categories: { performance: { score: 0.42 }, seo: { score: 0.9 } },
        audits: {
          "largest-contentful-paint": { displayValue: "5.1 s" },
          "render-blocking-resources": { title: "Elimina los recursos que bloquean el renderizado", score: 0.3, details: { type: "opportunity" } },
          "uses-webp": { title: "ok", score: 1, details: { type: "opportunity" } },
        },
      },
    });
    expect(s).toMatchObject({
      scores: { performance: 42, seo: 90, accessibility: null },
      fieldData: { overall: "AVERAGE", metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 3100, category: "AVERAGE" }, INTERACTION_TO_NEXT_PAINT: null } },
      lab: { "largest-contentful-paint": "5.1 s" },
      opportunities: ["Elimina los recursos que bloquean el renderizado"],
    });
    expect(pagespeedSignals({ error: { message: "quota" } })).toEqual({ error: "quota" });
    expect(pagespeedSignals({ lighthouseResult: {} }).fieldData).toBeNull();
  });
});

describe("audit sources", () => {
  test("collects every source, isolates failures, keeps the PageSpeed key out of the reported URL", async () => {
    const fetched: string[] = [];
    const fetchRaw = async (url: string) => {
      fetched.push(url);
      if (url === "https://laespiga.example/") return page(url, HTML);
      if (url === "http://laespiga.example/") return page("https://laespiga.example/", HTML);
      if (url.endsWith("/robots.txt")) return page(url, "User-agent: *\nAllow: /\nSitemap: https://laespiga.example/sitemap-index.xml", "text/plain");
      if (url.endsWith("/sitemap-index.xml")) return page(url, "<sitemapindex><sitemap><loc>x</loc></sitemap></sitemapindex>", "application/xml");
      if (url.startsWith("https://www.googleapis.com/pagespeedonline/")) return page(url, JSON.stringify({ lighthouseResult: { categories: { performance: { score: 0.5 } } } }), "application/json");
      throw new Error(`unexpected ${url}`);
    };
    const audit = createAuditSources({
      fetchRaw,
      dns: fakeDns,
      tlsProbe: async () => {
        throw new Error("certificate expired");
      },
      pagespeedKey: "KEY123",
      businessProfile: async () => [{ source: "gbp.metricool", data: { reviewsWithoutReply: 2 } }],
    });
    const data = await audit.collect({ tenantId: "t", target: { site: "https://laespiga.example/", whatsapp: "+507 6000-0000" } });
    const by = Object.fromEntries(data.map((d) => [d.source, d]));
    expect(Object.keys(by)).toEqual(["site.homepage", "site.https-redirect", "site.tls", "site.robots", "site.sitemap", "pagespeed.mobile", "dns.spf", "dns.dmarc", "dns.mx", "gbp.metricool"]);
    expect(by["site.homepage"]!.data).toMatchObject({ status: 200, title: "Panadería La Espiga & Café | Ciudad de Panamá", whatsapp: { matchesGivenNumber: true } });
    expect(by["site.https-redirect"]!.data).toMatchObject({ redirectsToHttps: true });
    expect(by["site.tls"]!.data).toEqual({ error: "certificate expired" });
    expect(by["site.sitemap"]!).toMatchObject({ url: "https://laespiga.example/sitemap-index.xml", data: { listedInRobots: true, valid: true, kind: "index" } });
    expect(by["pagespeed.mobile"]!.data).toMatchObject({ scores: { performance: 50 } });
    expect(by["pagespeed.mobile"]!.url).not.toContain("KEY123");
    expect(fetched.find((u) => u.includes("pagespeedonline"))).toContain("key=KEY123");
    expect(by["dns.spf"]!.data).toMatchObject({ domain: "laespiga.example", present: true, allQualifier: "~" });
    expect(by["dns.dmarc"]!.data).toMatchObject({ present: false });
    expect(by["dns.mx"]!.data).toMatchObject({ present: true, exchanges: [{ exchange: "aspmx.l.google.com", priority: 1 }, { exchange: "alt1.aspmx.l.google.com", priority: 5 }] });
  });

  test("a fetcher that strips HTML is caught instead of reporting an empty page", async () => {
    const audit = createAuditSources({
      fetchRaw: async (url) => page(url, "solo texto"),
      dns: fakeDns,
      tlsProbe: async () => ({ authorized: true, authorizationError: null, protocol: "TLSv1.3", issuer: "X", validTo: null, daysLeft: null }),
    });
    const data = await audit.collect({ tenantId: "t", target: { site: "https://laespiga.example/" } });
    expect((data[0]!.data as { error: string }).error).toMatch(/raw HTML/);
  });

  test("private targets are refused before any connection, through safe-fetch and the TLS probe", async () => {
    const audit = createAuditSources({ fetchRaw: (u, o) => safeFetchText(u, o), dns: fakeDns });
    await expect(audit.collect({ tenantId: "t", target: { site: "http://10.0.0.1/" } })).rejects.toThrow(/interna/);
    await expect(audit.collect({ tenantId: "t", target: { site: "http://localhost:3001/" } })).rejects.toThrow(/interna/);
    expect(() => probeTls("192.168.1.1")).toThrow(/interna/);
    expect(() => probeTls("169.254.169.254")).toThrow(/interna/);
    await expect(safeFetchText("http://127.0.0.1/robots.txt")).rejects.toThrow(/interna/);
  });
});

describe("presence checks from a quick audit", () => {
  test("each judged task gets ok or a reason; a failed source gives no verdict", () => {
    const { checks, social } = presenceChecks([
      { source: "site.homepage", data: { status: 200, title: "Sol", metaDescription: "Pan", viewport: "width=device-width", openGraph: { title: "Sol" }, structuredData: { types: ["Bakery", "LocalBusiness"] }, analytics: [], telLinks: 1, socialProfiles: ["https://instagram.com/sol"] } },
      { source: "site.tls", data: { authorized: true, daysLeft: 40 } },
      { source: "site.https-redirect", data: { redirectsToHttps: true } },
      { source: "site.robots", data: { status: 200, disallowAll: false, blockedAgents: ["gptbot", "oai-searchbot"] } },
      { source: "site.sitemap", data: { error: "timeout" } },
      { source: "dns.spf", data: { present: true, multiple: true } },
      { source: "dns.dmarc", data: { present: false } },
      { source: "dns.mx", data: { present: true } },
    ]);
    expect(checks["hosting-https"]?.ok).toBe(true);
    expect(checks["titulos-meta"]?.ok).toBe(true);
    expect(checks["open-graph"]?.ok).toBe(false);
    expect(checks["datos-estructurados-negocio"]?.ok).toBe(true);
    expect(checks["canales-contacto"]?.ok).toBe(true);
    expect(checks["ga4-propiedad"]?.ok).toBe(false);
    expect(checks["robots-txt"]?.ok).toBe(true);
    // GPTBot (training) blocked is fine; OAI-SearchBot (ChatGPT search) blocked is not.
    expect(checks["ia-acceso-rastreadores"]).toEqual({ ok: false, detail: "robots.txt bloquea a oai-searchbot." });
    expect(checks["sitemap-xml"]).toBeUndefined();
    expect(checks.spf?.ok).toBe(false);
    expect(checks.dmarc?.ok).toBe(false);
    expect(checks["correo-dominio"]?.ok).toBe(true);
    expect(social).toEqual(["https://instagram.com/sol"]);
  });
});
