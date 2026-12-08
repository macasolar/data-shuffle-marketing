import { describe, expect, test } from "vitest";
import {
  checkArticleLinks,
  checkBannedPhrases,
  checkCitations,
  checkEmDash,
  checkLinkConsistency,
  checkWordLimits,
  checkWrittenUrls,
  EM_DASH,
  staleReason,
  words,
} from "../src/checks/index.js";
import { confirmedEntry } from "../src/engine/runner.js";
import { entry, samplePosts, TENANT_A, TENANT_B } from "./fakes.js";

describe("checks", () => {
  test("em dash anywhere is a problem, with its path", () => {
    const r = checkEmDash({ posts: [{ text: `uno ${EM_DASH} dos` }] });
    expect(r.problems).toEqual([{ where: "posts[0].text", message: expect.stringContaining("U+2014") }]);
    expect(checkEmDash({ a: "uno - dos" }).problems).toEqual([]);
  });

  test("word limits per template, counting words without the <b> markup", () => {
    expect(words("Una <b>palabra</b> naranja")).toBe(3);
    expect(checkWordLimits(samplePosts()).problems).toEqual([]);
    const long = samplePosts({ templateFields: { kicker: "uno dos tres cuatro cinco seis", titulo: "t", cuerpo: "c", cta: "" } });
    const where = checkWordLimits(long).problems.map((p) => p.where);
    expect(where).toEqual(["posts[0].templateFields.kicker", "posts[0].templateFields.cta"]);
  });

  test("carousel: kicker and cta in templateFields, title and body per slide", () => {
    const ok = samplePosts({
      template: "instagram-carousel",
      templateFields: { kicker: "Datos", cta: "Guárdelo" },
      slides: [{ title: "Uno", body: "Dos" }],
    });
    expect(checkWordLimits(ok).problems).toEqual([]);
    const bad = samplePosts({
      template: "instagram-carousel",
      templateFields: { kicker: "Datos", cta: "Guárdelo" },
      slides: [{ title: "a b c d e f g h i j", body: "" }],
    });
    expect(checkWordLimits(bad).problems.map((p) => p.where)).toEqual(["posts[0].slides[0].title", "posts[0].slides[0].body"]);
    expect(checkWordLimits(samplePosts({ template: "instagram-carousel", templateFields: { kicker: "k", cta: "c" } })).problems[0]!.where).toBe("posts[0].slides");
  });

  test("v2 templates: their own limits, numero in characters, the carousel's cover and close pages", () => {
    const big = (numero: string) => samplePosts({ template: "big-number", templateFields: { numero, que_es: "facturas al mes", contexto: "c", fuente: "f" } });
    expect(checkWordLimits(big("500M+")).problems).toEqual([]);
    expect(checkWordLimits(big("1234567 8")).problems[0]).toMatchObject({ where: "posts[0].templateFields.numero", message: expect.stringContaining("9 caracteres") });
    const card = samplePosts({ template: "case-card", templateFields: { sector: "Salud privada hoy mismo", problema: "p", solucion: "s", resultado: "r" } });
    expect(checkWordLimits(card).problems.map((p) => p.where)).toEqual(["posts[0].templateFields.sector"]);
    const carousel = (fields: Record<string, string>) =>
      checkWordLimits(samplePosts({ template: "carousel", templateFields: fields, slides: [{ title: "Uno", body: "Dos" }] })).problems.map((p) => p.where);
    expect(carousel({ kicker: "Caso", titulo: "Tres pasos", promesa: "p", cta: "Escríbanos" })).toEqual([]);
    // titulo fits the cover (7) but not the close (6): close.titulo overrides it there.
    expect(carousel({ kicker: "Caso", titulo: "a b c d e f g", promesa: "p", cta: "c" })).toEqual(["posts[0].templateFields.titulo"]);
    expect(carousel({ kicker: "Caso", titulo: "a b c d e f g", "close.titulo": "Hablemos", promesa: "p", cta: "c" })).toEqual([]);
  });

  test("banned phrases ignore accents and case; urgency only warns; machine fields are skipped", () => {
    const r = checkBannedPhrases({ posts: [{ text: "Es importante señalar que ofrecemos Soluciones Integrales.\nEn conclusión, es crucial.", template: "mejores practicas" }] });
    expect(r.problems.map((p) => p.message)).toEqual([expect.stringContaining("aviso de importancia"), expect.stringContaining("marketing genérico"), expect.stringContaining("cierre redundante")]);
    expect(r.warnings).toHaveLength(1);
    expect(checkBannedPhrases({ text: "No solo es rápido, sino también barato." }).problems).toHaveLength(1);
    expect(checkBannedPhrases(samplePosts()).problems).toEqual([]);
  });

  test("citations: unknown, unconfirmed, other tenant and missing sources are rejected", () => {
    const out = {
      claims: [
        { text: "ok", kbEntryIds: ["e1"] },
        { text: "otro cliente", kbEntryIds: ["x1"] },
        { text: "propuesto", kbEntryIds: ["p1"] },
        { text: "inventado", kbEntryIds: ["nope"] },
        { text: "sin fuente", kbEntryIds: [] },
        { text: "brief", kbEntryIds: ["brief"] },
      ],
    };
    const entries = [entry("e1"), entry("x1", { tenantId: TENANT_B }), entry("p1", { status: "proposed" })];
    const r = checkCitations(out, entries, TENANT_A);
    expect(r.problems.map((p) => p.where)).toEqual(["afirmación 2", "afirmación 3", "afirmación 4", "afirmación 5", "afirmación 6"]);
    // "brief" only where the workflow allows it
    expect(checkCitations(out, entries, TENANT_A, { allowBrief: true }).problems.map((p) => p.where)).not.toContain("afirmación 6");
  });

  test("freshness: prices 90 days, legal 180 days", () => {
    const now = new Date("2026-12-06");
    expect(staleReason(entry("a", { kind: "price", confirmedAt: "2026-08-01" }), now)).toMatch(/máximo 90/);
    expect(staleReason(entry("a", { kind: "price", confirmedAt: "2026-10-01" }), now)).toBeNull();
    expect(staleReason(entry("a", { kind: "legal", confirmedAt: "2026-05-01" }), now)).toMatch(/máximo 180/);
    expect(staleReason(entry("a", { kind: "legal", confirmedAt: null }), now)).toMatch(/sin fecha/);
    expect(staleReason(entry("a", { kind: "general", confirmedAt: "2020-01-01" }), now)).toBeNull();
  });

  test("citations: a price or legal fact past its freshness is refused", () => {
    const now = new Date("2026-12-06T12:00:00Z");
    const out = { claims: [{ text: "cuesta X", kbEntryIds: ["p"] }] };
    const old = checkCitations(out, [entry("p", { kind: "price", confirmedAt: "2026-08-01" })], TENANT_A, { now });
    expect(old.problems[0]!.message).toMatch(/reconfirmar.*máximo 90/);
    expect(checkCitations(out, [entry("p", { kind: "price", confirmedAt: "2026-11-01" })], TENANT_A, { now }).problems).toEqual([]);
  });

  test("a fact confirmed in the portal keeps its kind and date on its way to the knowledge base", () => {
    expect(confirmedEntry({ content: "c", source: "s", kind: "price", confirmedAt: "2026-12-06" })).toEqual({ content: "c", source: "s", kind: "price", confirmedAt: "2026-12-06" });
    expect(confirmedEntry({ content: "c", source: "s", kind: null, confirmedAt: null })).toEqual({ content: "c", source: "s" });
  });

  test("no written URL anywhere in a post: text, firstComment, altText, slides, templateFields", () => {
    expect(checkWrittenUrls(samplePosts()).problems).toEqual([]);
    const bad = samplePosts({
      templateFields: { kicker: "k", titulo: "visite www.evil.example", cuerpo: "c", cta: "c" },
      slides: [{ title: "t", body: "https://evil.example" }],
      altText: "wa.me/50760000000",
    });
    expect(checkWrittenUrls(bad).problems.map((p) => p.where)).toEqual(["posts[0].altText", "posts[0].slides[0].body", "posts[0].templateFields.titulo"]);
    // The full check (named in v3 yaml) includes the same URL problems.
    expect(checkLinkConsistency(bad).problems.filter((p) => p.message.includes("URL escrita"))).toHaveLength(3);
  });

  test("articles: only internal links, own images and listed URLs; no raw HTML", () => {
    const article = (body: string, frontmatter: Record<string, unknown> = {}) => ({ body, frontmatter, images: [{ filename: "cabecera.png" }] });
    const allowed = new Set(["https://dgi.mef.gob.pa/ley"]);
    const ok = "Vea [el pilar](/servicios/datos/), [otro](/blog/otro-post/) y [la ley](https://dgi.mef.gob.pa/ley). ![a](../../assets/cabecera.png)";
    expect(checkArticleLinks(article(ok), allowed).problems).toEqual([]);
    const bad = "[x](https://evil.example/oferta) [y](/contacto) [z](javascript:alert(1)) www.otro.example <iframe src=x></iframe>";
    const msgs = checkArticleLinks(article(bad, { href: "https://evil.example" }), allowed).problems.map((p) => p.message);
    expect(msgs.filter((m) => m.startsWith("enlace no permitido"))).toHaveLength(5);
    expect(msgs.some((m) => m.includes("HTML"))).toBe(true);
    expect(checkArticleLinks(article("a <b>b</b>"), allowed).problems[0]!.message).toMatch(/HTML/);
    expect(checkArticleLinks(article("x < 5 y > 3, <https://dgi.mef.gob.pa/ley>"), allowed).problems).toEqual([]);
  });
});
