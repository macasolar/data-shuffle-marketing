// Public image links (/f/...): served without login only for targets marked public; REST and MCP return the links.
// Same mock database as api-files.test.ts: each awaited query takes the next queued result.
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const results: unknown[][] = [];
const chain: object = new Proxy(function () {}, {
  get: (_t, prop) =>
    prop === "then"
      ? (ok: (v: unknown) => void, fail: (e: unknown) => void) => {
          const next = results.shift();
          return next ? ok(next) : fail(new Error("no queued result for this query"));
        }
      : prop === "transaction"
        ? (fn: (tx: object) => unknown) => fn(chain)
        : () => chain,
  apply: () => chain,
});
vi.mock("../src/db/client.js", () => ({ getDb: () => chain, getPool: () => ({ query: async () => ({ rows: [] }) }) }));
vi.mock("../src/webhooks/webhooks.js", async (orig) => ({ ...(await orig<typeof import("../src/webhooks/webhooks.js")>()), emit: vi.fn(async () => {}) }));
const FILE_ID = "00000000-0000-4000-8000-0000000000f1";
vi.mock("../src/media/checklist-files.js", async (orig) => ({
  ...(await orig<typeof import("../src/media/checklist-files.js")>()),
  saveChecklistFile: vi.fn(async (f: { name: string; mime: string; body: Buffer }) => ({ id: "00000000-0000-4000-8000-0000000000f1", name: f.name, mime: f.mime, size: f.body.length, createdAt: new Date("2026-12-12T10:00:00Z") })),
}));
// The bytes of a stored file: by path, so a test decides what each row reads.
const disk: Record<string, string> = {};
vi.mock("node:fs/promises", async (orig) => ({
  ...(await orig<typeof import("node:fs/promises")>()),
  readFile: vi.fn(async (p: string) => {
    const hit = Object.keys(disk).find((k) => p.endsWith(k));
    if (!hit) throw new Error("ENOENT");
    return Buffer.from(disk[hit]!, "latin1");
  }),
}));

const { buildApp } = await import("../src/app.js");
const { makeDeps, TENANT_A } = await import("./fakes.js");
const { fileUrls, publicTarget } = await import("../src/media/public-files.js");

const PUB = "abcdef0123456789";
const U = "00000000-0000-4000-8000-0000000000a1";
const KEY = "00000000-0000-4000-8000-0000000000b1";
const limits = { maxCompanies: 3, maxPeople: 6, api: true, mcp: true, apiDailyRequests: 100, ai: true };
const pro = { id: "pro", name: "Pro", priceUsd: 15, limits, status: "active", periodEnd: null };
const company = { id: TENANT_A, name: "Panadería Luz", role: "owner" };
const keyRow = { key: { id: KEY, name: "CI", tenantId: TENANT_A, scopes: ["read", "write"], revokedAt: null, expiresAt: null }, user: { id: U, role: "member" } };
const authed = [[keyRow], [{ id: U, role: "member" }], [pro], [{ requests: 1 }], []];
const bearer = { authorization: "Bearer dsk_live_test-secret" };

let app: FastifyInstance;
beforeAll(async () => {
  process.env.NODE_ENV = "test";
  app = await buildApp({ deps: () => makeDeps().deps, jwtSecret: "test-secret-not-real" });
  await app.ready();
});
afterAll(() => app.close());
beforeEach(() => {
  results.splice(0);
  for (const k of Object.keys(disk)) delete disk[k];
});

const get = (url: string, queued: unknown[][]) => (results.push(...queued), app.inject({ method: "GET", url }));
const row = (path: string, mime = "image/png", name = "logo.png") => ({ path, mime, name });
const PNG = "\x89PNG\r\n\x1a\nA";

describe("public file links", () => {
  test("a public slot is served without login with type, nosniff, CORS and a short cache", async () => {
    disk["a.png"] = PNG;
    const res = await get(`/f/${PUB}/media-kit/logo-primary/logo.png`, [[row("t/a.png")]]);
    expect(res.statusCode).toBe(200);
    expect(res.headers).toMatchObject({ "content-type": "image/png", "x-content-type-options": "nosniff", "access-control-allow-origin": "*", "cache-control": "public, max-age=300" });
    expect(res.headers["content-disposition"]).toMatch(/^inline/);
    expect(res.rawPayload.toString("latin1")).toBe(PNG);
  });

  test("an SVG carries the sandbox CSP", async () => {
    disk["a.svg"] = "<svg xmlns='http://www.w3.org/2000/svg'/>";
    const res = await get(`/f/${PUB}/media-kit/logo-primary/a.svg`, [[row("t/a.svg", "image/svg+xml", "a.svg")]]);
    expect(res.headers["content-type"]).toContain("image/svg+xml");
    expect(res.headers["content-security-policy"]).toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
  });

  test("a private target is 404 and never reads the database", async () => {
    // legal-identity/registration-documents is a document field: not public
    const res = await get(`/f/${PUB}/legal-identity/registration-documents/id.png`, []);
    expect(res.statusCode).toBe(404);
    expect((await get(`/f/${PUB}/media-kit/logo-vector/x.svg`, [])).statusCode).toBe(404);
  });

  test("a deleted file or a paused company is 404 (the query finds no row)", async () => {
    expect((await get(`/f/${PUB}/media-kit/favicon/f.png`, [[]])).statusCode).toBe(404);
    expect((await get(`/f/${PUB}/media-kit/photos/${FILE_ID}/f.png`, [[]])).statusCode).toBe(404);
  });

  test("a missing file on disk is 404", async () => {
    expect((await get(`/f/${PUB}/media-kit/favicon/f.png`, [[row("t/gone.png")]])).statusCode).toBe(404);
  });

  test("latest follows the newest file after a re-upload; the versioned link keeps its file and is immutable", async () => {
    disk["old.png"] = "old";
    disk["new.png"] = "new";
    expect((await get(`/f/${PUB}/media-kit/logo-primary/logo.png`, [[row("t/old.png")]])).rawPayload.toString()).toBe("old");
    expect((await get(`/f/${PUB}/media-kit/logo-primary/logo.png`, [[row("t/new.png")]])).rawPayload.toString()).toBe("new");
    const v = await get(`/f/${PUB}/media-kit/logo-primary/${FILE_ID}/logo.png`, [[row("t/old.png")]]);
    expect(v.rawPayload.toString()).toBe("old");
    expect(v.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  test("which targets are public: kit images yes, documents and videos no, the apple cover photo field yes", () => {
    expect(publicTarget("media-kit", "logo-primary")).toEqual({ multiple: false });
    expect(publicTarget("media-kit", "photos")).toEqual({ multiple: true });
    for (const slot of ["logo-vector", "videos", "tagline", "nope"]) expect(publicTarget("media-kit", slot), slot).toBeUndefined();
    expect(publicTarget("apple-images", "cover-photo")).toEqual({ multiple: false });
    expect(publicTarget("legal-identity", "registration-documents")).toBeUndefined();
    expect(publicTarget("profile-cover-images", "image-releases")).toBeUndefined();
  });

  test("fileUrls: versioned and latest for one file, versioned only for several, null when private", () => {
    const f = { id: FILE_ID, name: "Mi logo.png", itemId: "media-kit", fieldId: "logo-primary" };
    expect(fileUrls(PUB, f)).toEqual({ publicUrl: `/f/${PUB}/media-kit/logo-primary/${FILE_ID}/Mi%20logo.png`, latestUrl: `/f/${PUB}/media-kit/logo-primary/Mi%20logo.png` });
    expect(fileUrls(PUB, { ...f, fieldId: "photos" }).latestUrl).toBeNull();
    expect(fileUrls(PUB, { ...f, fieldId: "photos" }).publicUrl).toContain("/photos/");
    expect(fileUrls(PUB, { ...f, fieldId: "logo-vector" })).toEqual({ publicUrl: null, latestUrl: null });
  });
});

describe("links in the API", () => {
  const multipart = (name: string, type: string, data: string) => {
    const b = "XBOUNDARYX";
    return { payload: Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n${data}\r\n--${b}--\r\n`, "latin1"), headers: { "content-type": `multipart/form-data; boundary=${b}` } };
  };
  const rpc = (queued: unknown[][], name: string, args: object) => {
    results.push(...queued);
    return app.inject({ method: "POST", url: "/api/mcp", headers: { ...bearer, accept: "application/json, text/event-stream", "content-type": "application/json" }, payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } });
  };
  const text = (res: { json(): { result?: { content: { text: string }[] } } }) => res.json().result?.content[0]?.text ?? "";

  test("REST upload to a public slot returns publicUrl and latestUrl; ", async () => {
    const send = (slot: string, queued: unknown[][]) => {
      results.push(...authed, [company], ...queued);
      const m = multipart("logo.png", "image/png", PNG);
      return app.inject({ method: "POST", url: `/api/v1/companies/${TENANT_A}/brand-kit/files/${slot}`, payload: m.payload, headers: { ...bearer, ...m.headers } });
    };
    const ok = await send("logo-primary", [[], [], [{ publicId: PUB }]]);
    expect(ok.statusCode, ok.body).toBe(201);
    expect(ok.json()).toMatchObject({ publicUrl: `/f/${PUB}/media-kit/logo-primary/${FILE_ID}/logo.png`, latestUrl: `/f/${PUB}/media-kit/logo-primary/logo.png` });
  });

  test("MCP list_files carries the links", async () => {
    const created = new Date("2026-12-12T10:00:00Z");
    const files = [
      { id: FILE_ID, itemId: "media-kit", fieldId: "logo-primary", name: "logo.png", mime: "image/png", size: 9, createdAt: created },
      { id: FILE_ID, itemId: "media-kit", fieldId: "logo-vector", name: "logo.svg", mime: "image/svg+xml", size: 9, createdAt: created },
    ];
    const res = await rpc([...authed, [company], files, [{ publicId: PUB }]], "list_files", { company_id: TENANT_A });
    const list = JSON.parse(text(res)) as { target: string; publicUrl: string | null; latestUrl: string | null }[];
    expect(list.find((f) => f.target === "kit:logo-primary")).toMatchObject({ publicUrl: `/f/${PUB}/media-kit/logo-primary/${FILE_ID}/logo.png`, latestUrl: `/f/${PUB}/media-kit/logo-primary/logo.png` });
    expect(list.find((f) => f.target === "kit:logo-vector")).toMatchObject({ publicUrl: null, latestUrl: null });
  });
});
