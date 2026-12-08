// Brand HTML templates (brand/templates/<name>.html) to PNG with the Chromium of the Playwright image.
// Port of ds/render.py: {{field}} filled, page size read from the template, fonts awaited before the shot.
// Nothing is written to disk: the filled page and the brand files are served to the browser through
// request interception, and every other request is refused.
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Route } from "playwright-core";
import type { RenderRequest, TemplateRenderer } from "../connectors/types.js";
import { StepError, TransientError } from "../engine/types.js";

// A reserved origin (.invalid never resolves): the page lives here so its relative links (_base-v2.css,
// _logo.svg, ../fonts/*) become requests this module answers from BRAND_DIR. Fonts do not load over file://.
export const PAGE_ORIGIN = "http://brand.invalid";
const PAGE_URL = `${PAGE_ORIGIN}/templates/__page.html`;
const ASSET_EXTENSIONS = new Set([".css", ".svg", ".png", ".jpg", ".jpeg", ".webp", ".woff2", ".woff"]);
const TEMPLATE_NAME = /^[a-z0-9][a-z0-9-]*$/;
const SIZE = /html,\s*body\s*{\s*width:\s*(\d+)px;\s*height:\s*(\d+)px/;

/** BRAND_DIR, else the repo's marketing/brand/ (dist/render/ and src/render/ sit four levels below the repo root). */
export const defaultBrandDir = () => process.env.BRAND_DIR || fileURLToPath(new URL("../../../../marketing/brand/", import.meta.url));

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

// Fields where one word may be wrapped in <b> to color it (brand/templates/README.md, "Plantillas v2").
export const BOLD_FIELDS: ReadonlySet<string> = new Set(["titulo", "que_es", "pregunta"]);

/** Escapes a value for HTML. With allowBold, a balanced, attribute-free <b>...</b> survives, nothing else. */
export function escapeField(value: string, allowBold = false): string {
  const escaped = value.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
  return allowBold ? escaped.replace(/&lt;b&gt;(.*?)&lt;\/b&gt;/g, "<b>$1</b>") : escaped;
}

/** {{field}} substitution. A missing or empty field is an error: a blank headline is worse than a failed step. */
export function fill(html: string, fields: Record<string, string>, template: string): string {
  const missing = new Set<string>();
  const out = html.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    const v = fields[name];
    if (v == null || v.trim() === "") missing.add(name);
    return escapeField(v ?? "", BOLD_FIELDS.has(name));
  });
  if (missing.size) throw new StepError(`plantilla ${template}: faltan campos: ${[...missing].join(", ")}`);
  return out;
}

/** The template's file, after refusing anything that is not a plain template name (no paths, no _partials). */
export function templateFile(brandDir: string, name: string): string {
  if (!TEMPLATE_NAME.test(name)) throw new StepError(`nombre de plantilla no válido: ${JSON.stringify(name)}`);
  return path.join(brandDir, "templates", `${name}.html`);
}

/** The width and height of `html, body { width: Npx; height: Npx }`, the canvas the network expects. */
export function pageSize(html: string, template: string): { width: number; height: number } {
  const m = SIZE.exec(html);
  if (!m) throw new StepError(`plantilla ${template}: falta la regla "html, body { width: Npx; height: Npx }"`);
  return { width: Number(m[1]), height: Number(m[2]) };
}

/** The file a page request may read: a css, image or font in brandDir/templates or brandDir/fonts on PAGE_ORIGIN, else null. */
export function assetPath(brandDir: string, url: string): string | null {
  let pathname: string;
  try {
    const u = new URL(url);
    if (u.origin !== PAGE_ORIGIN) return null;
    pathname = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  const root = path.resolve(brandDir);
  const file = path.resolve(root, `.${pathname}`);
  // Only brand/templates (css, logo) and brand/fonts; a path that resolves anywhere else is refused.
  if (![path.join(root, "templates"), path.join(root, "fonts")].some((dir) => file.startsWith(dir + path.sep))) return null;
  return ASSET_EXTENSIONS.has(path.extname(file).toLowerCase()) ? file : null;
}

// The slice of the browser a page script sees, typed here because tsconfig has no DOM lib.
type FontEnv = {
  document: {
    fonts: { ready: Promise<unknown>; load(font: string): Promise<unknown>; check(font: string): boolean };
    querySelectorAll(selector: string): ArrayLike<unknown>;
  };
  getComputedStyle(el: unknown): { fontFamily: string; fontWeight: string; fontStyle: string };
  requestAnimationFrame(cb: () => void): unknown;
};

/**
 * Runs inside the page (serialized by page.evaluate, so it must not reference anything outside itself).
 * Waits for document.fonts.ready, loads every face the page uses, and returns the ones that still fail
 * document.fonts.check; then waits two frames so the loaded faces are painted before the screenshot.
 * With font-display: block a shot taken too early has invisible text, not a fallback face.
 */
export async function settleFonts(env?: FontEnv): Promise<string[]> {
  const w = env ?? (globalThis as unknown as FontEnv);
  await w.document.fonts.ready;
  const specs = new Set<string>();
  for (const el of Array.from(w.document.querySelectorAll("*"))) {
    const cs = w.getComputedStyle(el);
    const family = cs.fontFamily.split(",")[0]?.trim();
    if (family) specs.add(`${cs.fontStyle} ${cs.fontWeight} 40px ${family}`);
  }
  await Promise.all([...specs].map((f) => w.document.fonts.load(f).catch(() => undefined)));
  const failed = [...specs].filter((f) => !w.document.fonts.check(f));
  for (let i = 0; i < 2; i++) await new Promise<void>((resolve) => w.requestAnimationFrame(() => resolve()));
  return failed;
}

export type Page = { template: string; fields: Record<string, string> };

/**
 * The pages of a request, in order. Without slides: one page. With slides, when <template>-cover,
 * -slide and -close all exist: cover, one slide per entry, close (fields `cover.x` / `close.x` override
 * `x` on that page). Otherwise every slide renders on the template itself (the older instagram-carousel).
 * `slide` and `total` are always set here, never by the model; a slide's title and body fill titulo and cuerpo.
 */
export async function planPages(req: RenderRequest, exists: (template: string) => Promise<boolean>): Promise<Page[]> {
  templateFile("", req.template); // refuses a bad name before any lookup
  const slides = req.slides ?? [];
  if (!slides.length) return [{ template: req.template, fields: req.fields }];
  // "carousel" and "carousel-cover" both name the cover/slide/close family.
  const t = req.template.replace(/-cover$/, "");
  const family = (await Promise.all([`${t}-cover`, `${t}-slide`, `${t}-close`].map(exists))).every(Boolean);
  const offset = family ? 1 : 0;
  const total = String(slides.length + 2 * offset);
  const only = (prefix: string) =>
    Object.fromEntries(Object.entries(req.fields).flatMap(([k, v]) => (k.startsWith(prefix) ? [[k.slice(prefix.length), v]] : [])));
  const middle = slides.map((s, i) => ({
    template: family ? `${t}-slide` : req.template,
    fields: { ...req.fields, titulo: s.title, cuerpo: s.body, slide: String(i + 1 + offset), total },
  }));
  if (!family) return middle;
  return [
    { template: `${t}-cover`, fields: { ...req.fields, ...only("cover."), slide: "1", total } },
    ...middle,
    { template: `${t}-close`, fields: { ...req.fields, ...only("close."), slide: total, total } },
  ];
}

export type BrowserRenderer = TemplateRenderer & { close(): Promise<void> };

export function createTemplateRenderer(opts: { brandDir?: string; executablePath?: string } = {}): BrowserRenderer {
  const brandDir = path.resolve(opts.brandDir ?? defaultBrandDir());
  // Unset: playwright-core's own lookup, which in the Playwright image finds its preinstalled Chromium.
  const executablePath = opts.executablePath ?? (process.env.CHROMIUM_PATH || undefined);
  let browser: Promise<Browser> | undefined;

  // One browser per process, relaunched only after it dies or fails to start.
  const getBrowser = () =>
    (browser ??= chromium.launch({ executablePath }).then(
      (b) => (b.on("disconnected", () => (browser = undefined)), b),
      (err: unknown) => {
        browser = undefined;
        throw err;
      },
    ));

  const exists = (template: string) =>
    access(templateFile(brandDir, template)).then(
      () => true,
      () => false,
    );

  async function shoot(b: Browser, page: Page): Promise<Buffer> {
    let html: string;
    try {
      html = await readFile(templateFile(brandDir, page.template), "utf8");
    } catch (err) {
      if (err instanceof StepError) throw err;
      throw new StepError(`no existe la plantilla ${page.template}`);
    }
    const viewport = pageSize(html, page.template);
    const filled = fill(html, page.fields, page.template);
    const context = await b.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers: "block" });
    try {
      await context.route("**/*", async (route: Route) => {
        const url = route.request().url();
        if (url === PAGE_URL) return route.fulfill({ body: filled, contentType: "text/html; charset=utf-8" });
        const file = assetPath(brandDir, url);
        if (!file) return route.abort("blockedbyclient");
        await route.fulfill({ path: file }).catch(() => route.abort("filenotfound"));
      });
      const tab = await context.newPage();
      await tab.goto(PAGE_URL, { waitUntil: "load" });
      const failed = await tab.evaluate(settleFonts, undefined);
      // A font that did not load in time is worth the engine's retry.
      if (failed.length) throw new TransientError(`plantilla ${page.template}: no cargaron las fuentes ${failed.join("; ")}`);
      return await tab.screenshot({ type: "png" });
    } finally {
      await context.close();
    }
  }

  return {
    async render(req) {
      const pages = await planPages(req, exists);
      const b = await getBrowser();
      const pngs: Buffer[] = [];
      for (const page of pages) pngs.push(await shoot(b, page));
      return { pngs };
    },
    async close() {
      const b = browser;
      browser = undefined;
      if (b) await (await b).close();
    },
  };
}
