// Kit fields with their files, the duplicate message, the server version, single-use upload links and upload_from_url.
// Same mock database as api-files.test.ts: each awaited query takes the next queued result.
import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const results: unknown[][] = [];
const inserts: Record<string, unknown>[][] = [];
const chain: object = new Proxy(function () {}, {
  get: (_t, prop) =>
    prop === "then"
      ? (ok: (v: unknown) => void, fail: (e: unknown) => void) => {
          const next = results.shift();
          return next ? ok(next) : fail(new Error("no queued result for this query"));
        }
      : prop === "transaction"
        ? (fn: (tx: object) => unknown) => fn(chain)
        : prop === "values"
          ? (v: Record<string, unknown> | Record<string, unknown>[]) => (inserts.push(Array.isArray(v) ? v : [v]), chain)
          : () => chain,
  apply: () => chain,
});
vi.mock("../src/db/client.js", () => ({ getDb: () => chain, getPool: () => ({ query: async () => ({ rows: [] }) }) }));
vi.mock("../src/webhooks/webhooks.js", async (orig) => ({ ...(await orig<typeof import("../src/webhooks/webhooks.js")>()), emit: vi.fn(async () => {}) }));
vi.mock("../src/connectors/safe-fetch.js", async (orig) => ({ ...(await orig<typeof import("../src/connectors/safe-fetch.js")>()), getOnce: vi.fn() }));
const FILE_ID = "00000000-0000-4000-8000-0000000000f1";
vi.mock("../src/media/checklist-files.js", async (orig) => ({
  ...(await orig<typeof import("../src/media/checklist-files.js")>()),
  saveChecklistFile: vi.fn(async (f: { name: string; mime: string; body: Buffer }) => ({ id: "00000000-0000-4000-8000-0000000000f1", name: f.name, mime: f.mime, size: f.body.length, createdAt: new Date("2026-12-12T10:00:00Z") })),
}));

const { buildApp } = await import("../src/app.js");
const { saveChecklistFile } = await import("../src/media/checklist-files.js");
const { getOnce } = await import("../src/connectors/safe-fetch.js");
const { makeDeps, TENANT_A } = await import("./fakes.js");

const U = "00000000-0000-4000-8000-0000000000a1";
const KEY = "00000000-0000-4000-8000-0000000000b1";
const limits = { maxCompanies: 3, maxPeople: 6, api: true, mcp: true, apiDailyRequests: 100, ai: true };
const pro = { id: "pro", name: "Pro", priceUsd: 15, limits, status: "active", periodEnd: null };
const company = () => ({ id: TENANT_A, name: "Panadería Luz", role: "owner" });
const keyRow = (scopes = ["read", "write"], tenantId: string | null = TENANT_A) => ({ key: { id: KEY, name: "CI", tenantId, scopes, revokedAt: null, expiresAt: null }, user: { id: U, role: "member" } });
const authed = (key = keyRow()) => [[key], [{ id: U, role: "member" }], [pro], [{ requests: 1 }], []];
const bearer = { authorization: "Bearer dsk_live_test-secret" };
const PUB = [{ publicId: "abcdef0123456789" }];
const PNG = "\x89PNG\r\n\x1a\nDATA";
const AT = new Date("2026-12-12T10:00:00Z");

let app: FastifyInstance;
beforeAll(async () => {
  process.env.NODE_ENV = "test";
  app = await buildApp({ deps: () => makeDeps().deps, jwtSecret: "test-secret-not-real" });
  await app.ready();
});
afterAll(() => app.close());
beforeEach(() => {
  results.splice(0);
  inserts.splice(0);
  vi.mocked(saveChecklistFile).mockClear();
  vi.mocked(getOnce).mockReset();
});

const rpc = (queued: unknown[][], method: string, params?: object) => {
  results.push(...queued);
  return app.inject({ method: "POST", url: "/api/mcp", headers: { ...bearer, accept: "application/json, text/event-stream", "content-type": "application/json" }, payload: { jsonrpc: "2.0", id: 1, method, params } });
};
const call = (queued: unknown[][], name: string, args: object) => rpc(queued, "tools/call", { name, arguments: args });
const out = (res: { json(): { result?: { content: { text: string }[] } } }) => res.json().result?.content[0]?.text ?? "";
const get = (url: string, queued: unknown[][]) => {
  results.push(...queued);
  return app.inject({ method: "GET", url: `/api/v1${url}`, headers: bearer });
};

describe("kit fields in get_task and get_section", () => {
  test("a kit field returns the files of its slots and the text of a text slot", async () => {
    const file = { id: FILE_ID, fieldId: "logo-symbol", name: "symbol.png", mime: "image/png", size: 12, createdAt: AT };
    const progress = [{ itemId: "media-kit", status: "pending", note: null, values: { "logo-usage": "Keep 2x margin" } }];
    const res = await get(`/companies/${TENANT_A}/tasks/logo-variants`, [...authed(), [company()], progress, [file], PUB, []]);
    const fields = res.json().fields as { id: string; value: string | null; files?: { id: string; publicUrl: string | null; latestUrl: string | null }[] }[];
    const symbol = fields.find((f) => f.id.endsWith("/square-symbol"))!;
    expect(symbol.files).toEqual([expect.objectContaining({ id: FILE_ID, name: "symbol.png", mime: "image/png", size: 12, publicUrl: expect.stringContaining(`/f/abcdef0123456789/media-kit/logo-symbol/${FILE_ID}/`), latestUrl: expect.stringContaining("symbol.png") })]);
    expect(fields.find((f) => f.id.endsWith("/minimum-size-and-clear-space"))).toMatchObject({ value: "Keep 2x margin", files: [] });
    expect(fields.find((f) => f.id.endsWith("/dark-background-version"))).toMatchObject({ value: null, files: [] });
    expect(fields.find((f) => f.id.endsWith("/available-variants"))?.files).toBeUndefined();
    const sec = await get(`/companies/${TENANT_A}/sections/business`, [...authed(), [company()], progress, [file], PUB]);
    const logo = (sec.json().tasks as { id: string; fields: { id: string; files?: unknown[] }[] }[]).find((t) => t.id === "logo-variants")!;
    expect(logo.fields.find((f) => f.id.endsWith("/square-symbol"))?.files).toHaveLength(1);
  });
});

describe("file_exists names the target and the file", () => {
  test("kit:<slot>, the existing file id, never the internal media-kit name", async () => {
    const m = await call([...authed(), [company()], [{ id: FILE_ID, name: "old.png" }]], "upload_file", { company_id: TENANT_A, target: "kit:favicon", filename: "f.png", content_base64: Buffer.from(PNG, "latin1").toString("base64") });
    const msg = out(m);
    expect(msg).toContain("kit:favicon");
    expect(msg).toContain(FILE_ID);
    expect(msg).toContain("delete_file");
    expect(msg).not.toContain("media-kit");
  });
});

describe("server version", () => {
  test("instructions carry it and the reconnect hint, wizard-only or not; get_usage has serverVersion", async () => {
    const init = { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } };
    const full = (await rpc(authed(), "initialize", init)).json().result.instructions as string;
    expect(full).toMatch(/server version \S+/);
    expect(full).toMatch(/\/mcp, then reconnect/);
    const free = { ...pro, limits: { ...limits, mcp: false, api: false } };
    const wiz = (await rpc([[keyRow(["read", "write"], null)], [free], [{ requests: 1 }], []], "initialize", init)).json().result.instructions as string;
    expect(wiz).toMatch(/only the profile wizard/);
    expect(wiz).toMatch(/\/mcp, then reconnect/);
    const usage = await call([...authed(), []], "get_usage", {});
    expect(JSON.parse(out(usage)).serverVersion).toMatch(/\S/);
  });
});

describe("create_upload_url and PUT /api/uploads/:token", () => {
  const link = async () => {
    const res = await call([...authed(), [company()], []], "create_upload_url", { company_id: TENANT_A, target: "kit:logo-primary", filename: "logo.png" });
    const body = JSON.parse(out(res)) as { uploadUrl: string; expiresAt: string; method: string; maxBytes: number };
    return { body, token: body.uploadUrl.split("/").pop()! };
  };
  const row = (over: Record<string, unknown> = {}) => ({ id: "t1", tenantId: TENANT_A, target: "kit:logo-primary", filename: "logo.png", mime: null, apiKeyId: KEY, expiresAt: new Date(Date.now() + 600_000), usedAt: null, ...over });
  const who = [{ key: { id: KEY, userId: U, tenantId: TENANT_A, name: "CI", revokedAt: null }, role: "member" }];
  const put = (token: string, queued: unknown[][], data = PNG) => {
    results.push(...queued);
    return app.inject({ method: "PUT", url: `/api/uploads/${token}`, payload: Buffer.from(data, "latin1"), headers: { "content-type": "image/png" } });
  };
  const TOKEN = "A".repeat(43);

  test("the link is made, only its hash is stored, and the PUT stores the file as the key", async () => {
    const { body, token } = await link();
    expect(body).toMatchObject({ method: "PUT", maxBytes: 25 * 1024 * 1024, uploadUrl: expect.stringMatching(/\/api\/uploads\/[A-Za-z0-9_-]{43}$/) });
    expect(new Date(body.expiresAt).getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
    const stored = inserts.flat().find((r) => "tokenHash" in r)!;
    expect(stored).toMatchObject({ tokenHash: createHash("sha256").update(token).digest("hex"), target: "kit:logo-primary", filename: "logo.png", apiKeyId: KEY, tenantId: TENANT_A });
    expect(JSON.stringify(stored)).not.toContain(token);
    const res = await put(token, [[row()], who, [{ id: "t1" }], [company()], [], [], PUB]);
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ id: FILE_ID, target: "kit:logo-primary", name: "logo.png", size: 12 });
    expect(saveChecklistFile).toHaveBeenCalledWith(expect.objectContaining({ itemId: "media-kit", fieldId: "logo-primary", userId: U }));
    expect(inserts.flat().find((r) => r.kind === "file")).toMatchObject({ actorType: "key", actorId: KEY });
  });

  test("an expired or used link is 410, an unknown one 404", async () => {
    const old = await put(TOKEN, [[row({ expiresAt: new Date(Date.now() - 1000) })]]);
    expect(old.statusCode).toBe(410);
    expect(old.json().error.code).toBe("upload_url_expired");
    const used = await put(TOKEN, [[row({ usedAt: new Date() })]]);
    expect(used.statusCode).toBe(410);
    expect(used.json().error.code).toBe("upload_url_used");
    const raced = await put(TOKEN, [[row()], who, []]);
    expect(raced.statusCode).toBe(410);
    expect((await put(TOKEN, [[]])).statusCode).toBe(404);
    expect(saveChecklistFile).not.toHaveBeenCalled();
  });

  test("bytes that are not the type are refused and the link is given back", async () => {
    const res = await put(TOKEN, [[row()], who, [{ id: "t1" }], [company()], []], "not a png at all");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("mime_mismatch");
    expect(saveChecklistFile).not.toHaveBeenCalled();
  });

  test("a read-only key cannot make a link; a wizard-only connection does not have the tool", async () => {
    const ro = await call([...authed(keyRow(["read"])), [company()]], "create_upload_url", { company_id: TENANT_A, target: "kit:logo-primary", filename: "a.png" });
    expect(out(ro)).toMatch(/can only read/);
    results.splice(0); // the refused call left unused answers
    const free = { ...pro, limits: { ...limits, mcp: false, api: false } };
    const list = await rpc([[keyRow(["read", "write"], null)], [free], [{ requests: 1 }], []], "tools/list");
    const names = list.json().result.tools.map((t: { name: string }) => t.name);
    expect(names).not.toContain("create_upload_url");
    expect(names).not.toContain("upload_from_url");
  });
});

describe("upload_from_url", () => {
  const args = (url: string, extra: object = {}) => ({ company_id: TENANT_A, target: "kit:logo-primary", url, ...extra });
  const page = (over: object = {}) => ({ status: 200, contentType: "image/png", body: Buffer.from(PNG, "latin1"), truncated: false, ...over });

  test("downloads, checks the bytes and stores like upload_file; the name comes from the URL", async () => {
    vi.mocked(getOnce).mockResolvedValueOnce(page());
    const res = await call([...authed(), [company()], [], [], PUB], "upload_from_url", args("https://cdn.example.com/brand/logo%20v2.png"));
    expect(JSON.parse(out(res))).toMatchObject({ id: FILE_ID, target: "kit:logo-primary", name: "logo v2.png", mime: "image/png", size: 12 });
    expect(vi.mocked(getOnce).mock.calls[0]![0].hostname).toBe("cdn.example.com");
  });

  test("private addresses and plain http are refused before any request", async () => {
    for (const url of ["https://10.0.0.5/a.png", "https://localhost/a.png", "http://example.com/a.png", "https://user:pw@example.com/a.png", "file:///etc/passwd"]) {
      const res = await call([...authed(), [company()]], "upload_from_url", args(url));
      expect(out(res), url).toMatch(/https and point to a public address/);
    }
    expect(getOnce).not.toHaveBeenCalled();
  });

  test("a redirect to a private address is refused; a long chain is refused", async () => {
    vi.mocked(getOnce).mockResolvedValueOnce(page({ status: 302, location: "https://192.168.1.1/a.png", body: Buffer.alloc(0) }));
    const priv = await call([...authed(), [company()]], "upload_from_url", args("https://example.com/a.png"));
    expect(out(priv)).toMatch(/public address/);
    expect(getOnce).toHaveBeenCalledTimes(1);
    vi.mocked(getOnce).mockReset().mockResolvedValue(page({ status: 301, location: "https://example.com/next", body: Buffer.alloc(0) }));
    const loop = await call([...authed(), [company()]], "upload_from_url", args("https://example.com/a.png"));
    expect(out(loop)).toMatch(/Too many redirects/);
    expect(getOnce).toHaveBeenCalledTimes(4);
  });

  test("a download past the size limit, an error status and a wrong type are refused", async () => {
    vi.mocked(getOnce).mockResolvedValueOnce(page({ truncated: true }));
    expect(out(await call([...authed(), [company()]], "upload_from_url", args("https://example.com/big.png")))).toMatch(/too large/);
    vi.mocked(getOnce).mockResolvedValueOnce(page({ status: 404 }));
    expect(out(await call([...authed(), [company()]], "upload_from_url", args("https://example.com/none.png")))).toMatch(/answered 404/);
    vi.mocked(getOnce).mockResolvedValueOnce(page({ contentType: "image/png", body: Buffer.from("<html>nope</html>") }));
    expect(out(await call([...authed(), [company()]], "upload_from_url", args("https://example.com/a.png")))).toMatch(/not a valid image\/png/);
    expect(saveChecklistFile).not.toHaveBeenCalled();
  });

  test("a read-only key is refused", async () => {
    expect(out(await call(authed(keyRow(["read"])), "upload_from_url", args("https://example.com/a.png")))).toMatch(/can only read/);
  });
});

describe("REST routes", () => {
  test("upload-urls and files/from-url are in the OpenAPI document, English and Spanish", async () => {
    for (const [file, text] of [["openapi.json", /single-use link/], ["openapi.es.json", /enlace de un solo uso/]] as const) {
      const doc = (await app.inject({ method: "GET", url: `/api/v1/${file}` })).json();
      expect(doc.paths["/api/v1/companies/{id}/upload-urls"].post.summary).toMatch(text);
      expect(doc.paths["/api/v1/companies/{id}/files/from-url"].post.summary).toBeTruthy();
    }
  });
});
