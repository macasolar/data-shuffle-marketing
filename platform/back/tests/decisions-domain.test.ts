// Decisions log (portal, v1, MCP; history rows, roles, scopes, snapshot, diff, restore, get_business_facts) and the
// domain-check routes. Same mock database as versions.test.ts: each awaited query takes the next queued result.
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const results: unknown[][] = [];
const inserts: Record<string, unknown>[][] = [];
const updates: Record<string, unknown>[] = [];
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
          : prop === "set"
            ? (v: Record<string, unknown>) => (updates.push(v), chain)
            : () => chain,
  apply: () => chain,
});
vi.mock("../src/db/client.js", () => ({ getDb: () => chain, getPool: () => ({ query: async () => ({ rows: [] }) }) }));
vi.mock("../src/webhooks/webhooks.js", async (orig) => ({ ...(await orig<typeof import("../src/webhooks/webhooks.js")>()), emit: vi.fn(async () => {}) }));
const getOnce = vi.fn();
vi.mock("../src/connectors/safe-fetch.js", async (orig) => ({ ...(await orig<typeof import("../src/connectors/safe-fetch.js")>()), getOnce: (...a: unknown[]) => getOnce(...a) }));

const { buildApp } = await import("../src/app.js");
const history = await import("../src/api/history.js");
const { resetBootstrap } = await import("../src/api/domain-check.js");
const { makeDeps, TENANT_A } = await import("./fakes.js");

const U = "00000000-0000-4000-8000-0000000000a1";
const KEY = "00000000-0000-4000-8000-0000000000b1";
const D1 = "00000000-0000-4000-8000-0000000000d1";
const at = new Date("2026-12-10T10:00:00Z");
const limits = { maxCompanies: 3, maxPeople: 6, api: true, mcp: true, apiDailyRequests: 100, ai: true, historyDays: 365 };
const pro = { id: "pro", name: "pro", priceUsd: 0, limits, status: "active", periodEnd: null };
const free = { id: "free", name: "free", priceUsd: 0, limits: { ...limits, api: false, mcp: false, apiDailyRequests: 0 }, status: "active", periodEnd: null };
const company = (role = "owner") => ({ id: TENANT_A, name: "Panadería Luz", role });
const row = (over: Record<string, unknown> = {}) => ({ id: D1, tenantId: TENANT_A, at, title: "Domain", body: "Cheaper renewal", status: "decided", createdByType: "key", createdById: KEY, createdByLabel: "CI", updatedAt: at, deletedAt: null, ...over });
const keyRow = (scopes = ["read", "write"]) => ({ key: { id: KEY, name: "CI", tenantId: TENANT_A, scopes, revokedAt: null, expiresAt: null }, user: { id: U, role: "member" } });
const authed = (key = keyRow()) => [[key], [{ id: U, role: "member" }], [pro], [{ requests: 1 }], []];
const bearer = { authorization: "Bearer dsk_live_test-secret" };
const changeRows = () => inserts.flat().filter((r) => r.kind === "decision");

let app: FastifyInstance;
let member: string;
beforeAll(async () => {
  process.env.NODE_ENV = "test";
  app = await buildApp({ deps: () => makeDeps().deps, jwtSecret: "test-secret-not-real" });
  await app.ready();
  member = app.jwt.sign({ id: U, email: "jose@example.com", role: "member", tenantId: null });
});
afterAll(() => app.close());
beforeEach(() => {
  results.splice(0);
  inserts.splice(0);
  updates.splice(0);
  getOnce.mockReset();
  resetBootstrap();
});

const api = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, queued: unknown[][], payload?: object) => {
  results.push(...queued);
  return app.inject({ method, url: `/api/v1${url}`, payload, headers: bearer });
};
const portal = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, queued: unknown[][], payload?: object) => {
  results.push(...queued);
  return app.inject({ method, url: `/api${url}`, payload, headers: { authorization: `Bearer ${member}` } });
};
const rpc = (queued: unknown[][], name: string, args: object, wizard = false) => {
  results.push(...queued);
  return app.inject({
    method: "POST",
    url: "/api/mcp",
    headers: { ...bearer, accept: "application/json, text/event-stream", "content-type": "application/json" },
    payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
  }).then((r) => ({ ...r, wizard }));
};
const out = (r: { json(): { result: { isError?: boolean; content: { text: string }[] } } }) => r.json().result.content[0]!.text;
const url = `/companies/${TENANT_A}/decisions`;

describe("decisions through the public API", () => {
  test("POST creates one (201) and writes a decision change row as the key", async () => {
    const res = await api("POST", url, [...authed(), [company()], [row()], []], { title: "Domain", body: "Cheaper renewal" });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ id: D1, title: "Domain", status: "decided", createdBy: "CI" });
    expect(inserts.find((i) => "title" in i[0]!)).toEqual([expect.objectContaining({ tenantId: TENANT_A, title: "Domain", status: "decided", createdByType: "key", createdByLabel: "CI" })]);
    expect(changeRows()).toEqual([expect.objectContaining({ taskId: "decisions", fieldId: D1, oldValue: null, actorType: "key", newValue: JSON.stringify({ title: "Domain", body: "Cheaper renewal", status: "decided" }) })]);
  });

  test("a read-only key is refused (403) and a bad status or a long title is 400", async () => {
    expect((await api("POST", url, authed(keyRow(["read"])), { title: "x" })).json().error.code).toBe("insufficient_scope");
    expect((await api("PATCH", `${url}/${D1}`, authed(keyRow(["read"])), { status: "rejected" })).statusCode).toBe(403);
    expect((await api("DELETE", `${url}/${D1}`, authed(keyRow(["read"])))).statusCode).toBe(403);
    expect((await api("POST", url, authed(), { title: "x", status: "maybe" })).statusCode).toBe(400);
    expect((await api("POST", url, authed(), { title: "x".repeat(201) })).statusCode).toBe(400);
    expect((await api("POST", url, authed(), { title: "x", body: "y".repeat(5001) })).statusCode).toBe(400);
  });

  test("GET lists newest first; PATCH changes the status with a history row; DELETE soft-deletes with one", async () => {
    const list = await api("GET", url, [...authed(), [company()], [row()]]);
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json()).toEqual([expect.objectContaining({ id: D1, createdBy: "CI" })]);
    const patch = await api("PATCH", `${url}/${D1}`, [...authed(), [company()], [row()], [row({ status: "rejected" })], []], { status: "rejected" });
    expect(patch.statusCode, patch.body).toBe(200);
    expect(patch.json().status).toBe("rejected");
    expect(changeRows()[0]).toMatchObject({ oldValue: expect.stringContaining('"decided"'), newValue: expect.stringContaining('"rejected"') });
    const del = await api("DELETE", `${url}/${D1}`, [...authed(), [company()], [row()], []]);
    expect(del.statusCode, del.body).toBe(204);
    expect(updates.at(-1)).toHaveProperty("deletedAt");
    expect(changeRows()[1]).toMatchObject({ oldValue: expect.any(String), newValue: null });
  });

  test("a decision that does not exist is 404", async () => {
    expect((await api("PATCH", `${url}/${D1}`, [...authed(), [company()], []], { title: "x" })).statusCode).toBe(404);
  });

  test("MCP: add_decision, update_decision, list_decisions", async () => {
    const add = await rpc([...authed(), [company()], [row()], []], "add_decision", { company_id: TENANT_A, title: "Domain", body: "Cheaper renewal" });
    expect(JSON.parse(out(add))).toMatchObject({ id: D1, status: "decided" });
    const upd = await rpc([...authed(), [company()], [row()], [row({ title: "New" })], []], "update_decision", { company_id: TENANT_A, decision_id: D1, title: "New" });
    expect(JSON.parse(out(upd)).title).toBe("New");
    const list = await rpc([...authed(), [company()], [row()]], "list_decisions", { company_id: TENANT_A });
    expect(JSON.parse(out(list))).toHaveLength(1);
    const ro = await rpc(authed(keyRow(["read"])), "add_decision", { company_id: TENANT_A, title: "x" });
    expect(ro.json().result.isError).toBe(true);
    expect(changeRows()).toHaveLength(2);
  });
});

describe("decisions in the portal", () => {
  test("an editor writes: create, edit, delete each leave a change row as the person", async () => {
    const made = await portal("POST", url, [[{ role: "editor" }], [row({ createdByType: "user", createdById: U, createdByLabel: "jose@example.com" })], []], { title: "Domain" });
    expect(made.statusCode, made.body).toBe(201);
    expect(changeRows()[0]).toMatchObject({ actorType: "user", actorId: U, actorLabel: "jose@example.com" });
    expect((await portal("PATCH", `${url}/${D1}`, [[{ role: "editor" }], [row()], [row({ body: "x" })], []], { body: "x" })).statusCode).toBe(200);
    expect((await portal("DELETE", `${url}/${D1}`, [[{ role: "editor" }], [row()], []])).statusCode).toBe(204);
    expect(changeRows()).toHaveLength(3);
  });

  test("someone outside the company is refused and a decision change cannot be undone", async () => {
    expect((await portal("GET", url, [[]])).statusCode).toBe(403);
    const undo = await portal("POST", `/companies/${TENANT_A}/changes/${D1}/undo`, [[{ role: "owner" }], [{ id: D1, kind: "decision", tenantId: TENANT_A, undoneAt: null }]]);
    expect(undo.statusCode).toBe(409);
    expect(undo.json().error.code).toBe("not_undoable");
  });
});

describe("decisions in versions", () => {
  const d = { id: D1, title: "Domain", body: "b", status: "decided" };
  const snap = (decisions?: (typeof d)[]) => ({ progress: [], files: [], context: "", decisions });

  test("the diff lists added, edited and removed decisions, readable; a version without the list is skipped", () => {
    expect(history.diffSnapshots(snap([]), snap([d]))).toEqual([expect.objectContaining({ kind: "decision", key: D1, before: null })]);
    expect(history.diffSnapshots(snap([d]), snap([{ ...d, status: "rejected" }]))).toHaveLength(1);
    expect(history.diffSnapshots(snap([d]), snap([]))).toEqual([expect.objectContaining({ before: expect.any(String), after: null })]);
    expect(history.diffSnapshots(snap(undefined), snap([d]))).toEqual([]);
    const sections = history.sectionsOf(history.diffSnapshots(snap([]), snap([d])), "en");
    expect(sections[0]).toMatchObject({ sectionId: "decisions", sectionName: "Decisions", items: [{ kind: "decision", after: "[decided] Domain\nb" }] });
  });

  test("restore puts a deleted decision back", async () => {
    const V1 = "00000000-0000-4000-8000-0000000000e1";
    const version = { id: V1, tenantId: TENANT_A, name: "Antes", kind: "manual", createdBy: U, createdAt: new Date(), snapshot: snap([d]) };
    const snapQ = (ds: (typeof d)[]) => [[], [], [{ settings: {} }], ds];
    const res = await portal("POST", `/companies/${TENANT_A}/versions/${V1}/restore`, [[{ role: "owner" }], [{ id: U, role: "member" }], [pro], [version], [], ...snapQ([]), ...snapQ([]), [{ id: V1, name: "x", kind: "before_restore", createdAt: at }], [{ id: D1 }], []], {});
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ changed: 1 });
    expect(updates.find((u) => "title" in u)).toMatchObject({ title: "Domain", status: "decided", deletedAt: null });
    expect(changeRows()).toEqual([expect.objectContaining({ fieldId: D1, oldValue: null, newValue: expect.stringContaining("Domain") })]);
  });
});

describe("domain check", () => {
  const rdap404 = () => getOnce.mockImplementation(async (u: URL) => (u.hostname === "data.iana.org" ? { status: 200, body: Buffer.from(JSON.stringify({ services: [[["com"], ["https://rdap.example-registry.com/"]]] })), truncated: false } : { status: 404, body: Buffer.alloc(0), truncated: false }));

  test("v1: looks free, and a bad name is 400", async () => {
    rdap404();
    const ok = await api("GET", "/domain-check?name=panaderia-luz.com", authed());
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ status: "looks_free", label: "Looks free" });
    expect((await api("GET", "/domain-check?name=Bad.COM", authed())).json().error.code).toBe("bad_domain");
  });

  test("portal: the same answer for a member", async () => {
    rdap404();
    const res = await portal("GET", `/checklist/domain-check?name=panaderia-luz.com`, [[{ tenantId: TENANT_A }]]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().status).toBe("looks_free");
  });

  test("MCP: wizard-only tokens can use check_domain", async () => {
    rdap404();
    const wizardAuthed = [[{ key: { id: KEY, name: "Claude", tenantId: null, scopes: ["read", "write"], revokedAt: null, expiresAt: null }, user: { id: U, role: "member" } }], [free], [{ requests: 1 }], []];
    const res = await rpc(wizardAuthed, "check_domain", { name: "panaderia-luz.com" });
    expect(res.statusCode, res.body).toBe(200);
    expect(JSON.parse(out(res))).toMatchObject({ status: "looks_free" });
    const bad = await rpc([[], ...wizardAuthed].slice(1), "check_domain", { name: "nope" });
    expect(bad.json().result.isError).toBe(true);
  });
});
