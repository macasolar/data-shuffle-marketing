// A free plan connects an AI only for the profile wizard: OAuth token, few tools, 200 requests a day; company creation by tool; task lists follow the profile.
// No database: each awaited query answers with the next queued result (see public-api.test.ts).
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

const { buildApp } = await import("../src/app.js");
const { makeDeps, TENANT_A } = await import("./fakes.js");

const limits = { maxCompanies: 1, maxPeople: 1, api: false, mcp: false, apiDailyRequests: 0, ai: false };
const free = { id: "free", name: "Gratis", priceUsd: 0, limits, status: "active", periodEnd: null };
const keyRow = (over: Record<string, unknown> = {}) => ({
  key: { id: "00000000-0000-4000-8000-0000000000k1", tenantId: null, scopes: ["read", "write"], name: "Claude (conector)", revokedAt: null, expiresAt: null, ...over },
  user: { id: "00000000-0000-4000-8000-0000000000u1", role: "member" },
});
/** The key check: key, (company key: its owner), plan, usage counter, lastUsedAt. */
const authed = (requests = 1, key = keyRow(), plan: object = free) => [[key], ...(key.key.tenantId ? [[{ id: key.user.id, role: "member" }]] : []), [plan], [{ requests }], []];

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
});

const rpc = (queued: unknown[][], method: string, params?: object) => {
  results.push(...queued);
  return app.inject({
    method: "POST",
    url: "/api/mcp",
    headers: { authorization: "Bearer dsk_live_test-secret", accept: "application/json, text/event-stream", "content-type": "application/json" },
    payload: { jsonrpc: "2.0", id: 1, method, params },
  });
};
const call = (queued: unknown[][], name: string, args: object = {}) => rpc(queued, "tools/call", { name, arguments: args });
const text = (res: { json(): { result: { content: { text: string }[] } } }) => res.json().result.content[0]!.text;

describe("wizard-only MCP on a plan without MCP", () => {
  test("an OAuth token sees only the wizard tools", async () => {
    const res = await rpc(authed(), "tools/list");
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().result.tools.map((t: { name: string }) => t.name).sort()).toEqual(["check_domain", "create_company", "get_profile", "get_profile_questions", "get_usage", "list_companies", "set_profile"]);
  });

  test("the daily quota is 200, not the plan's 0", async () => {
    expect((await rpc(authed(200), "tools/list")).statusCode).toBe(200);
    const over = await rpc(authed(201), "tools/list");
    expect(over.statusCode).toBe(429);
    results.splice(0); // the failed check left its unused answers
    const usage = await call([...authed(), []], "get_usage");
    expect(JSON.parse(text(usage))).toMatchObject({ dailyLimit: 200, note: expect.stringMatching(/only the profile wizard/) });
  });

  test("a company key on that plan is still 402", async () => {
    expect((await rpc(authed(1, keyRow({ tenantId: TENANT_A })), "tools/list")).statusCode).toBe(402);
  });

  test("get_profile_questions needs no company", async () => {
    const res = await call(authed(), "get_profile_questions", { lang: "en" });
    const out = JSON.parse(text(res));
    expect(out.questions.map((q: { key: string }) => q.key)).toContain("model");
    expect(out.questions.find((q: { key: string }) => q.key === "visits").askWhen).toMatch(/not online/);
    expect(out.how).toMatch(/set_profile/);
  });
});

describe("create_company", () => {
  test("creates the company for the person behind the token", async () => {
    const res = await call([...authed(), [free], [{ n: 0 }], [{ id: TENANT_A, name: "Panadería Luz" }], []], "create_company", { name: "Panadería Luz" });
    expect(res.json().result.isError).toBeUndefined();
    expect(JSON.parse(text(res))).toEqual({ id: TENANT_A, name: "Panadería Luz" });
    expect(inserts.flat()).toEqual(expect.arrayContaining([expect.objectContaining({ role: "owner", tenantId: TENANT_A })]));
  });

  test("the plan's company limit is refused, in English", async () => {
    const res = await call([...authed(), [free], [{ n: 1 }]], "create_company", { name: "Otra" });
    expect(res.json().result).toMatchObject({ isError: true, content: [{ text: "Your plan does not include this. Upgrade your plan to use it." }] });
  });

  test("a company key and a read-only connection cannot create", async () => {
    const pro = { ...free, limits: { ...limits, mcp: true, apiDailyRequests: 100 } };
    const byKey = await call(authed(1, keyRow({ tenantId: TENANT_A }), pro), "create_company", { name: "Otra" });
    expect(text(byKey)).toBe("Company keys cannot create companies; connect with your account instead.");
    const readOnly = await call(authed(1, keyRow({ scopes: ["read"] })), "create_company", { name: "Otra" });
    expect(readOnly.json().result).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/only read/) }] });
  });
});

describe("set_profile and the task lists", () => {
  const company = { id: TENANT_A, name: "Panadería Luz", role: "owner" };

  test("set_profile accepts done, so the portal does not reopen the wizard", async () => {
    const res = await call([...authed(), [company], [], [], [], [], [company], [{ itemId: "business-profile", values: { done: "1" } }]], "set_profile", { company_id: TENANT_A, values: { done: "1" } });
    expect(res.json().result.isError, text(res)).toBeUndefined();
    expect(inserts.flat()).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "value", fieldId: "business-profile/done", newValue: "1" })]));
  });

  test("a task the profile rules out is na with applies false, unless it is done", async () => {
    const profile = { itemId: "business-profile", status: "pending", note: null, values: { model: "online" } };
    const pro = { ...free, limits: { ...limits, mcp: true, apiDailyRequests: 100 } };
    const list = JSON.parse(text(await call([...authed(1, keyRow(), pro), [company], [profile, { itemId: "bookings-google", status: "done", note: null, values: {} }]], "list_tasks", { company_id: TENANT_A })));
    const by = (id: string) => list.find((t: { id: string }) => t.id === id);
    expect(by("gbp-main-details")).toMatchObject({ status: "na", applies: false, whyNot: "Does not apply: you do not serve customers in person." });
    expect(by("bookings-google")).toMatchObject({ status: "done", applies: false });
    expect(by("own-domain")).toMatchObject({ status: "pending", applies: true, whyNot: null });
  });
});
