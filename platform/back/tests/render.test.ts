import path from "node:path";
import { MockImageModelV4 } from "ai/test";
import { describe, expect, test } from "vitest";
import { StepError } from "../src/engine/types.js";
import type { PriceRow } from "../src/llm/prices.js";
import { createGeminiImageGenerator, imageCost } from "../src/render/image-generator.js";
import {
  assetPath,
  createTemplateRenderer,
  defaultBrandDir,
  escapeField,
  fill,
  pageSize,
  PAGE_ORIGIN,
  planPages,
  settleFonts,
  templateFile,
} from "../src/render/template-renderer.js";

const BRAND = "/srv/brand";

describe("fill", () => {
  test("escapes every value", () => {
    expect(fill("<p>{{cuerpo}}</p>", { cuerpo: `<script>alert("x")</script> & 'y'` }, "t")).toBe(
      "<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;</p>",
    );
  });

  test("keeps a bare <b> only in the allowlisted fields", () => {
    expect(fill("{{titulo}}|{{cuerpo}}", { titulo: "Un <b>dato</b>", cuerpo: "Un <b>dato</b>" }, "t")).toBe(
      "Un <b>dato</b>|Un &lt;b&gt;dato&lt;/b&gt;",
    );
    expect(fill("{{que_es}}", { que_es: "<b>a</b>" }, "t")).toBe("<b>a</b>");
    expect(fill("{{pregunta}}", { pregunta: "<b>a</b>" }, "t")).toBe("<b>a</b>");
  });

  test("never lets attributes, other tags or an unbalanced <b> through", () => {
    expect(escapeField('<b onclick="x">a</b>', true)).toBe("&lt;b onclick=&quot;x&quot;&gt;a&lt;/b&gt;");
    expect(escapeField("<b>a", true)).toBe("&lt;b&gt;a");
    expect(escapeField("<i>a</i>", true)).toBe("&lt;i&gt;a&lt;/i&gt;");
    expect(escapeField("<b><img src=x></b>", true)).toBe("<b>&lt;img src=x&gt;</b>");
  });

  test("a missing or blank field stops the render", () => {
    expect(() => fill("{{titulo}} {{ref}} {{whatsapp}}", { titulo: "x", ref: " " }, "t")).toThrow(/ref, whatsapp/);
    expect(() => fill("{{a}}", {}, "t")).toThrow(StepError);
  });
});

describe("template names and size", () => {
  test("accepts plain names, old and new", () => {
    for (const n of ["linkedin", "instagram-carousel", "carousel-cover", "google-v2"]) {
      expect(templateFile(BRAND, n)).toBe(path.join(BRAND, "templates", `${n}.html`));
    }
  });

  test("refuses paths, partials and anything odd", () => {
    for (const n of ["../secret", "a/b", "_base", "linkedin.html", "", "Linkedin", "x\0"]) {
      expect(() => templateFile(BRAND, n)).toThrow(StepError);
    }
  });

  test("reads the canvas from the template", () => {
    expect(pageSize("html, body { width: 1080px; height: 1350px; }", "t")).toEqual({ width: 1080, height: 1350 });
    expect(() => pageSize("body {}", "t")).toThrow(StepError);
  });
});

describe("request blocking", () => {
  const at = (p: string) => `${PAGE_ORIGIN}${p}`;
  test("serves brand css, logo and fonts", () => {
    expect(assetPath(BRAND, at("/templates/_base-v2.css"))).toBe(`${BRAND}/templates/_base-v2.css`);
    expect(assetPath(BRAND, at("/templates/_logo.svg"))).toBe(`${BRAND}/templates/_logo.svg`);
    expect(assetPath(BRAND, at("/fonts/inter-400-latin.woff2"))).toBe(`${BRAND}/fonts/inter-400-latin.woff2`);
  });

  test("refuses other origins, schemes, traversal and non-asset files", () => {
    for (const url of [
      "https://fonts.googleapis.com/css2?family=Inter",
      "http://brand.invalid.evil.com/fonts/a.woff2",
      "file:///srv/brand/fonts/a.woff2",
      "data:font/woff2;base64,AAAA",
      at("/../../etc/passwd.css"),
      at("/templates/..%2f..%2fetc/x.css"),
      at("/templates/linkedin.html"),
      at("/README.md"),
      at("/fonts/%E0%A4%A.woff2"),
      "not a url",
    ]) {
      expect(assetPath(BRAND, url)).toBeNull();
    }
  });
});

describe("carousel pages", () => {
  const family = new Set(["carousel-cover", "carousel-slide", "carousel-close"]);
  const exists = async (t: string) => family.has(t);
  const slides = [
    { title: "Uno", body: "a" },
    { title: "Dos", body: "b" },
  ];

  test("a single image is one page", async () => {
    expect(await planPages({ template: "linkedin-v2", fields: { titulo: "x" } }, exists)).toEqual([
      { template: "linkedin-v2", fields: { titulo: "x" } },
    ]);
  });

  test("cover, one page per slide in order, close", async () => {
    for (const template of ["carousel", "carousel-cover"]) {
      const pages = await planPages(
        { template, fields: { titulo: "Portada", "close.titulo": "Cierre", ref: "AB12", slide: "9" }, slides },
        exists,
      );
      expect(pages.map((p) => p.template)).toEqual(["carousel-cover", "carousel-slide", "carousel-slide", "carousel-close"]);
      expect(pages.map((p) => [p.fields.slide, p.fields.total, p.fields.titulo])).toEqual([
        ["1", "4", "Portada"],
        ["2", "4", "Uno"],
        ["3", "4", "Dos"],
        ["4", "4", "Cierre"],
      ]);
      expect(pages.every((p) => p.fields.ref === "AB12")).toBe(true);
      expect(pages[2]?.fields.cuerpo).toBe("b");
    }
  });

  test("a template without the family renders every slide on itself", async () => {
    const pages = await planPages({ template: "instagram-carousel", fields: { cta: "Escríbenos" }, slides }, exists);
    expect(pages.map((p) => [p.template, p.fields.slide, p.fields.total, p.fields.titulo, p.fields.cta])).toEqual([
      ["instagram-carousel", "1", "2", "Uno", "Escríbenos"],
      ["instagram-carousel", "2", "2", "Dos", "Escríbenos"],
    ]);
  });

  test("a bad carousel name is refused before any file is read", async () => {
    await expect(planPages({ template: "../x", fields: {}, slides }, exists)).rejects.toThrow(StepError);
  });
});

describe("settleFonts", () => {
  function env(loaded: Set<string>, order: string[]) {
    const els = [
      { f: '"Space Grotesk", sans-serif', w: "700" },
      { f: '"Inter", sans-serif', w: "400" },
      { f: '"Inter", sans-serif', w: "400" },
    ];
    return {
      document: {
        fonts: {
          ready: Promise.resolve().then(() => void order.push("ready")),
          load: async (font: string) => {
            order.push(`load ${font}`);
            if (font.includes("Inter")) loaded.add(font);
          },
          check: (font: string) => loaded.has(font),
        },
        querySelectorAll: () => els,
      },
      getComputedStyle: (el: unknown) => {
        const e = el as { f: string; w: string };
        return { fontFamily: e.f, fontWeight: e.w, fontStyle: "normal" };
      },
      requestAnimationFrame: (cb: () => void) => {
        order.push("frame");
        setTimeout(cb, 0);
      },
    };
  }

  test("waits for ready, loads each face once, reports the ones not loaded, then two frames", async () => {
    const order: string[] = [];
    const failed = await settleFonts(env(new Set(), order));
    expect(failed).toEqual(['normal 700 40px "Space Grotesk"']);
    expect(order).toEqual(["ready", 'load normal 700 40px "Space Grotesk"', 'load normal 400 40px "Inter"', "frame", "frame"]);
  });

  test("nothing to report when every face loaded", async () => {
    expect(await settleFonts(env(new Set(['normal 700 40px "Space Grotesk"']), []))).toEqual([]);
  });
});

describe("image generator", () => {
  const prices: PriceRow[] = [
    { provider: "google", model: "img-1", validFrom: "2026-01-01", usdPerMtokIn: 2, usdPerMtokOut: 30, usdPerImage: 0.04, sourceUrl: "x" },
  ];
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

  test("passes prompt and aspect ratio, returns the bytes and the priced cost", async () => {
    const calls: unknown[] = [];
    const model = new MockImageModelV4({
      modelId: "img-1",
      doGenerate: async (opts) => {
        calls.push(opts);
        return {
          images: [png.toString("base64")],
          warnings: [],
          response: { timestamp: new Date(), modelId: "img-1", headers: {} },
          usage: { inputTokens: 1000, outputTokens: 1290, totalTokens: 2290 },
        };
      },
    });
    const gen = createGeminiImageGenerator("k", { imageModel: () => model, prices, now: () => new Date("2026-12-06T12:00:00Z") });
    const out = await gen.generate({ prompt: "una oficina", model: "img-1", aspectRatio: "4:5" });
    expect(out.png.equals(png)).toBe(true);
    expect(out.model).toBe("google/img-1");
    expect(out.costUsd).toBeCloseTo(0.04 + 0.002);
    expect(calls[0]).toMatchObject({ prompt: "una oficina", aspectRatio: "4:5", n: 1 });
  });

  test("cost is null without a price, never guessed", () => {
    expect(imageCost(undefined, 1, 10)).toBeNull();
    expect(imageCost({ ...prices[0]!, usdPerImage: null }, 1, 10)).toBeNull();
    expect(imageCost(prices[0], 2, undefined)).toBeCloseTo(0.08);
  });
});

// Launches Chromium: off unless RENDER_BROWSER_TEST=1 (and a Chromium playwright-core can find, or CHROMIUM_PATH).
describe.runIf(process.env.RENDER_BROWSER_TEST === "1")("real browser", () => {
  const pngSize = (b: Buffer) => [b.readUInt32BE(16), b.readUInt32BE(20)];

  test("renders a single image and a carousel at the template's size", async () => {
    const r = createTemplateRenderer({ brandDir: defaultBrandDir() });
    try {
      const base = { kicker: "Datos", titulo: "Un <b>dato</b>", cuerpo: "Cuerpo", whatsapp: "+507 0000-0000", ref: "T1" };
      const one = await r.render({ template: "linkedin-v2", fields: base });
      expect(one.pngs.map(pngSize)).toEqual([[1080, 1350]]);
      const car = await r.render({
        template: "carousel",
        fields: { ...base, promesa: "Promesa", cta: "Escríbenos" },
        slides: [{ title: "Uno", body: "a" }],
      });
      expect(car.pngs).toHaveLength(3);
      const old = await r.render({ template: "linkedin", fields: { kicker: "a", titulo: "b", cuerpo: "c", cta: "d" } });
      expect(old.pngs.map(pngSize)).toEqual([[1200, 627]]);
    } finally {
      await r.close();
    }
  });
});
