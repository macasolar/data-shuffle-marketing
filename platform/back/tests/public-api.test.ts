// The public API and the MCP server: key auth, plan and quota checks, and the read endpoints (writes: api-writes.test.ts). No database:
// db/client.js answers each awaited query with the next queued result (same trick as contract.test.ts).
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
      : () => chain,
  apply: () => chain,
});
vi.mock("../src/db/client.js", () => ({ getDb: () => chain, getPool: () => ({ query: async () => ({ rows: [] }) }) }));

vi.mock("../src/webhooks/webhooks.js", async (orig) => ({ ...(await orig<typeof import("../src/webhooks/webhooks.js")>()), emit: vi.fn(async () => {}) }));

const { buildApp } = await import("../src/app.js");
const { makeDeps, TENANT_A, TENANT_B } = await import("./fakes.js");

const SECRET = "dsk_live_test-secret";
const auth = { authorization: `Bearer ${SECRET}` };
const limits = { maxCompanies: 3, maxPeople: 6, api: true, mcp: true, apiDailyRequests: 100, ai: true };
const proPlan = { id: "pro", name: "Pro", priceUsd: 15, limits, status: "active", periodEnd: null };
const keyRow = (over: Record<string, unknown> = {}) => ({
  key: { id: "00000000-0000-4000-8000-0000000000k1", tenantId: null, scopes: ["read"], name: "k", revokedAt: null, expiresAt: null, ...over },
  user: { id: "00000000-0000-4000-8000-0000000000u1", role: "member" },
});
/** The queries the key check runs: the key, the plan, the usage counter and lastUsedAt. */
const authed = (requests = 1, plan: object = proPlan, key = keyRow()) => [[key], ...(key.key.tenantId ? [[{ id: key.user.id, role: "member" }]] : []), [plan], [{ requests }], []];
const company = { id: TENANT_A, name: "Panadería Luz", role: "owner" };

let app: FastifyInstance;
beforeAll(async () => {
  process.env.NODE_ENV = "test";
  app = await buildApp({ deps: () => makeDeps().deps, jwtSecret: "test-secret-not-real" });
  await app.ready();
});
afterAll(() => app.close());
beforeEach(() => void results.splice(0));

const get = (url: string, queued: unknown[][], headers: Record<string, string> = auth) => {
  results.push(...queued);
  return app.inject({ method: "GET", url, headers });
};

describe("API key auth", () => {
  test("no key, an unknown key and a revoked key are 401", async () => {
    expect((await get("/api/v1/companies", [], {})).statusCode).toBe(401);
    expect((await get("/api/v1/companies", [[]])).statusCode).toBe(401);
    const res = await get("/api/v1/companies", [[keyRow({ revokedAt: new Date() })]]);
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe("unauthorized");
    expect((await get("/api/v1/companies", [[keyRow({ expiresAt: new Date(Date.now() - 1000) })]])).statusCode).toBe(401);
  });

  test("errors are in English", async () => {
    const bad = await get("/api/v1/companies", [[]]);
    expect(bad.json()).toEqual({ error: { code: "unauthorized", message: "Invalid, expired or revoked API key or token." } });
    const quota = await get("/api/v1/companies", authed(101));
    expect(quota.json().error.message).toMatch(/^Daily request limit/);
  });

  test("a validation error keeps its detail, in English", async () => {
    const invalid = await get(`/api/v1/companies/${TENANT_A}/tasks?status=nope`, authed());
    expect(invalid.statusCode, invalid.body).toBe(400);
    expect(invalid.json().error.message).toMatch(/^Invalid input: /);
  });

  test("a plan without the API is 402", async () => {
    const res = await get("/api/v1/companies", authed(1, { ...proPlan, id: "free", limits: { ...limits, api: false } }));
    expect(res.statusCode).toBe(402);
    expect(res.json().error.code).toBe("plan_limit");
  });

  test("past the daily quota is 429", async () => {
    const res = await get("/api/v1/companies", authed(101));
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe("quota_exceeded");
  });
});

describe("GET /api/v1", () => {
  test("/companies lists the user's companies", async () => {
    const res = await get("/api/v1/companies", [...authed(), [company]]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual([company]);
  });

  test("a company key does not reach another company", async () => {
    const res = await get(`/api/v1/companies/${TENANT_A}`, [...authed(1, proPlan, keyRow({ tenantId: TENANT_B })), [company]]);
    expect(res.statusCode).toBe(404);
  });

  test("/tasks merges the catalogue with the company's progress", async () => {
    const res = await get(`/api/v1/companies/${TENANT_A}/tasks?status=done`, [...authed(), [company], [{ itemId: "legal-identity", status: "done", note: null, values: {} }]]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual([expect.objectContaining({ id: "legal-identity", status: "done" })]);
  });

  test("/facts returns the context and each task's values by field label, without internal keys", async () => {
    const res = await get(`/api/v1/companies/${TENANT_A}/facts`, [
      ...authed(),
      [company],
      [{ settings: { businessContext: "Panadería en David" } }],
      [
        { itemId: "business-nap", status: "done", note: null, values: { "exact-public-name": "Pan de Casa", extra: " " } },
        { itemId: "business-profile", status: "pending", note: null, values: { "plan-add": "x", baseline: "40" } },
      ],
      [{ id: "00000000-0000-4000-8000-0000000000d1", at: new Date(), title: "Domain: panderia.com", body: "Cheaper renewal", status: "decided", createdByLabel: "Claude", updatedAt: new Date() }],
    ]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ context: "Panadería en David", facts: [{ section: "Business and brand", values: { "Exact public name": "Pan de Casa" } }], decisions: [{ title: "Domain: panderia.com", createdBy: "Claude" }] });
    expect(res.json().facts).toHaveLength(1);
  });

  test("/plan is null before any plan job", async () => {
    const res = await get(`/api/v1/companies/${TENANT_A}/plan`, [...authed(), [company], []]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toBeNull();
  });

  test("/usage and the OpenAPI document", async () => {
    const res = await get("/api/v1/usage", [...authed(5), [{ day: new Date().toISOString().slice(0, 10), requests: 5 }]]);
    expect(res.json()).toEqual({ serverVersion: expect.any(String), today: 5, month: 5, dailyLimit: 100 });
    const doc = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    expect(Object.keys(doc.json().paths)).toContain("/api/v1/companies");
    expect(doc.json().info.title).toBe("Iapuru API");
    expect(Object.keys(doc.json().paths).some((p) => p.includes("/api/mcp") || p.includes("/auth"))).toBe(false);
  });

  test("the docs come in English by default and in Spanish, with a selector on the page", async () => {
    const en = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json();
    const es = (await app.inject({ method: "GET", url: "/api/v1/openapi.es.json" })).json();
    expect(en.paths["/api/v1/companies"].get.summary).toBe("Companies the key can reach");
    expect(es.paths["/api/v1/companies"].get.summary).toBe("Empresas a las que da acceso la clave");
    expect(en.info.description).toMatch(/read and update/);
    expect(es.info.description).toMatch(/leer y actualizar/);
    expect(Object.keys(es.paths)).toEqual(Object.keys(en.paths));
    const init = (await app.inject({ method: "GET", url: "/api/v1/docs/static/swagger-initializer.js" })).body;
    expect(init).toContain("/api/v1/openapi.es.json");
    expect(init).toContain("English");
  });

  test("the docs page links its assets under /api, with or without the trailing slash", async () => {
    for (const url of ["/api/v1/docs", "/api/v1/docs/"]) {
      const page = await app.inject({ method: "GET", url });
      expect(page.statusCode, url).toBe(200);
      const assets = [...page.body.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => new URL(m[1]!, `http://x${url}`).pathname);
      expect(assets.length).toBeGreaterThan(0);
      for (const a of assets) expect((await app.inject({ method: "GET", url: a })).statusCode, a).toBe(200);
    }
  });
});

describe("discovery: /v1/catalogue", () => {
  test("lists groups, sections and tasks without fields", async () => {
    const res = await get("/api/v1/catalogue", authed());
    expect(res.statusCode, res.body).toBe(200);
    const { groups } = res.json();
    expect(groups.map((g: { id: string }) => g.id)).toEqual(["base", "web", "local", "social", "growth", "automation"]);
    const business = groups[0].sections[0];
    expect(business).toMatchObject({ id: "business", name: "business" });
    expect(business.tasks[0]).toMatchObject({ id: "choose-name", name: "business.choose_name", priority: "essential" });
    expect(business.tasks[1]).toEqual({ id: "legal-identity", name: "business.legal_identity", title: "Legal business details", priority: "essential" });
  });

  test("a section has its tasks with fields, in English or Spanish, by id or name", async () => {
    const res = await get("/api/v1/catalogue/sections/business", authed());
    const nap = res.json().tasks.find((t: { id: string }) => t.id === "business-nap");
    expect(nap.fields[0]).toMatchObject({ id: "business-nap/exact-public-name", name: "business.nap.exact_public_name", aliases: [], type: "text", maxLength: 5000 });
    expect(res.headers.deprecation).toBeUndefined();
    const es = await get("/api/v1/catalogue/sections/business?lang=es", authed());
    expect(es.json().title).toBe("Negocio y marca");
    expect((await get("/api/v1/catalogue/sections/nope", authed())).statusCode).toBe(404);
  });

  test("a task by id or name; a kit field says so", async () => {
    const byId = await get("/api/v1/catalogue/tasks/logo-variants", authed());
    expect(byId.statusCode, byId.body).toBe(200);
    const byName = await get("/api/v1/catalogue/tasks/business.logo_variants", authed());
    expect(byName.json().id).toBe("logo-variants");
    expect(byId.json().fields.some((f: { type: string }) => f.type === "kit" || f.type === "file")).toBe(true);
  });

  test("needs a key", async () => {
    expect((await get("/api/v1/catalogue", [], {})).statusCode).toBe(401);
  });

  test("/companies/:id/tasks/:task accepts a name and returns both", async () => {
    const res = await get(`/api/v1/companies/${TENANT_A}/tasks/business.nap`, [...authed(), [company], [], []]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ id: "business-nap", name: "business.nap" });
  });
});

describe("POST /api/mcp", () => {
  const rpc = (queued: unknown[][], body: object) => {
    results.push(...queued);
    return app.inject({ method: "POST", url: "/api/mcp", headers: { ...auth, accept: "application/json, text/event-stream", "content-type": "application/json" }, payload: body });
  };

  test("tools/list and a tools/call", async () => {
    const list = await rpc(authed(), { jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json().result.tools.map((t: { name: string }) => t.name)).toEqual(["list_companies", "get_business_facts", "get_plan", "list_tasks", "get_task", "get_section", "set_fields", "set_task_status", "describe_section", "set_profile", "get_profile", "create_company", "get_profile_questions", "set_brand_kit", "get_brand_kit", "upload_file", "create_upload_url", "upload_from_url", "list_files", "delete_file", "run_task_ai", "get_job", "apply_job", "get_prompt", "list_versions", "create_version", "compare_versions", "what_changed", "check_domain", "list_decisions", "add_decision", "update_decision", "get_usage"]);

    const call = await rpc([...authed(), [company]], { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_companies", arguments: {} } });
    expect(JSON.parse(call.json().result.content[0].text)).toEqual([company]);
  });

  test("describe_section mirrors the endpoint", async () => {
    const call = await rpc(authed(), { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "describe_section", arguments: { section: "domain" } } });
    expect(JSON.parse(call.json().result.content[0].text)).toMatchObject({ id: "domain", tasks: [expect.objectContaining({ id: "own-domain" }), expect.anything(), expect.anything()] });
  });

  test("a company key on a plan without MCP is 402", async () => {
    const res = await rpc(authed(1, { ...proPlan, limits: { ...limits, mcp: false } }, keyRow({ tenantId: TENANT_A })), { jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(res.statusCode).toBe(402);
  });
});
