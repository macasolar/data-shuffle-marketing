// The API's writes (PATCH/PUT, ETag, Idempotency-Key, history, undo), company keys and OAuth with write access.
// No database: db/client.js answers each awaited query with the next queued result, and records the rows that
// are inserted (`values`) and updated (`set`). Real transactions and rollbacks are covered by the local smoke run.
import { createHash } from "node:crypto";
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

const { buildApp } = await import("../src/app.js");
const { makeDeps, TENANT_A, TENANT_B } = await import("./fakes.js");

const U = "00000000-0000-4000-8000-0000000000a1";
const U2 = "00000000-0000-4000-8000-0000000000a2";
const KEY = "00000000-0000-4000-8000-0000000000b1";
const CHANGE = "00000000-0000-4000-8000-0000000000d1";
const limits = { maxCompanies: 3, maxPeople: 6, api: true, mcp: true, apiDailyRequests: 100, ai: true };
const pro = { id: "pro", name: "Pro", priceUsd: 15, limits, status: "active", periodEnd: null };
const free = { ...pro, id: "free", name: "Gratis", limits: { ...limits, api: false } };
const company = (id = TENANT_A) => ({ id, name: "Panadería Luz", role: "owner" });
const keyRow = (over: Record<string, unknown> = {}) => ({
  key: { id: KEY, name: "CI", tenantId: TENANT_A, scopes: ["read", "write"], revokedAt: null, expiresAt: null, ...over },
  user: { id: U, role: "member" },
});
/** The key check: key, (company key: its owner), plan, usage counter, lastUsedAt. */
const authed = (key = keyRow(), plan: object = pro) => [[key], ...(key.key.tenantId ? [[{ id: U, role: "member" }]] : []), [plan], [{ requests: 1 }], []];
const bearer = { authorization: "Bearer dsk_live_test-secret" };
const NAP = "business-nap";
const NAME = "business-nap/exact-public-name";
const progress = (over: Record<string, unknown> = {}) => ({ itemId: NAP, status: "pending", note: null, values: {}, ...over });
/** What a PATCH on one task asks the database, after the key check. */
const patchQueue = (row?: object) => [[company()], row ? [row] : [], [], [], [company()], row ? [row] : [], []];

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
});

const api = (method: "GET" | "PATCH" | "PUT", url: string, queued: unknown[][], payload?: object, headers: Record<string, string> = {}) => {
  results.push(...queued);
  return app.inject({ method, url: `/api/v1${url}`, payload, headers: { ...bearer, ...headers } });
};
const portal = (method: "GET" | "POST" | "DELETE", url: string, queued: unknown[][], payload?: object) => {
  results.push(...queued);
  return app.inject({ method, url: `/api${url}`, payload, headers: { authorization: `Bearer ${member}` } });
};
const rows = (col: string) => inserts.flat().filter((r) => col in r);
const changeRows = () => rows("kind");
const upserts = () => rows("itemId");

describe("PATCH /v1/companies/{id}/tasks/{task}", () => {
  const url = `/companies/${TENANT_A}/tasks/${NAP}`;

  test("a read-only key cannot write", async () => {
    const res = await api("PATCH", url, authed(keyRow({ scopes: ["read"] })), { status: "done" });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toEqual({ code: "insufficient_scope", message: expect.stringMatching(/only read/) });
  });

  test("a key reaches only its own company", async () => {
    const res = await api("PATCH", `/companies/${TENANT_B}/tasks/${NAP}`, [...authed(), [company(TENANT_A)]], { status: "done" });
    expect(res.statusCode).toBe(404);
    expect(changeRows()).toHaveLength(0);
  });

  test("only what is sent changes: status and one field, by id or by name; each change is a history row", async () => {
    const res = await api("PATCH", url, [...authed(), ...patchQueue(progress({ values: { "legal-name": "Luz SA" } }))], {
      status: "done",
      values: { "business.nap.exact_public_name": " Pan de Luz " },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers.etag).toMatch(/^"[0-9a-f]{32}"$/);
    expect(res.json()).toMatchObject({ id: NAP, name: "business.nap" });
    expect(changeRows()).toEqual([
      expect.objectContaining({ kind: "status", fieldId: null, oldValue: "pending", newValue: "done", taskId: NAP, tenantId: TENANT_A, actorType: "key", actorId: KEY, actorLabel: "CI" }),
      expect.objectContaining({ kind: "value", fieldId: NAME, oldValue: null, newValue: "Pan de Luz" }),
    ]);
    // the other stored value is kept; the new one is trimmed
    expect(upserts()[0]).toMatchObject({ status: "done", note: null, values: { "legal-name": "Luz SA", "exact-public-name": "Pan de Luz" }, updatedBy: U });
  });

  test("null clears a value and the note; an unchanged request writes nothing", async () => {
    const row = progress({ note: "pendiente", values: { "exact-public-name": "Pan" } });
    const res = await api("PATCH", url, [...authed(), ...patchQueue(row)], { note: null, values: { [NAME]: null } });
    expect(res.statusCode, res.body).toBe(200);
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "note", oldValue: "pendiente", newValue: null }), expect.objectContaining({ kind: "value", oldValue: "Pan", newValue: null })]);
    expect(upserts()[0]).toMatchObject({ values: {} });

    const same = await api("PATCH", url, [...authed(), [company()], [row], [company()], [row], []], { status: "pending", note: "pendiente", values: { [NAME]: "Pan" } });
    expect(same.statusCode, same.body).toBe(200);
    expect(upserts().length).toBe(1); // only the first request's
  });

  test("an unknown field is 400 unknown_field and lists the valid ones", async () => {
    const res = await api("PATCH", url, [...authed(), [company()], []], { values: { nope: "x" } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("unknown_field");
    expect(res.json().error.message).toContain(`${NAME} (business.nap.exact_public_name)`);
  });

  test("a value over the field's maximum is 400 too_long and names the field", async () => {
    const res = await api("PATCH", url, [...authed(), [company()], []], { values: { [NAME]: "x".repeat(5001) } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("too_long");
    expect(res.json().error.message).toContain("business.nap.exact_public_name");
    expect((await api("PATCH", url, [...authed(), ...patchQueue(progress())], { values: { [NAME]: "x".repeat(5000) } })).statusCode).toBe(200);
  });

  test("brand-kit and file fields are 400 not_writable", async () => {
    const kit = await api("PATCH", `/companies/${TENANT_A}/tasks/logo-variants`, [...authed(), [company()], []], { values: { "original-vector-file": "x" } });
    expect(kit.json().error).toMatchObject({ code: "not_writable", message: expect.stringMatching(/brand kit/) });
    const file = await api("PATCH", `/companies/${TENANT_A}/tasks/legal-identity`, [...authed(), [company()], []], { values: { "registration-documents": "x" } });
    expect(file.json().error).toMatchObject({ code: "not_writable", message: expect.stringMatching(/files/) });
  });

  test("a copy field takes `field@lang` in the company's other languages only; other fields refuse it", async () => {
    const DESC = `/companies/${TENANT_A}/tasks/base-description`;
    const profile = [{ values: { language: "es", languages: "en,fr" } }];
    const saved = progress({ itemId: "base-description", values: { "medium-description": "Pan", "medium-description@en": "Bread" } });
    const ok = await api("PATCH", DESC, [...authed(), [company()], [progress({ itemId: "base-description" })], profile, [], [], [company()], [saved], []], { values: { "medium-description@EN": " Bread " } });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(upserts()[0]).toMatchObject({ values: { "medium-description@en": "Bread" } });
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "value", fieldId: "base-description/medium-description@en", newValue: "Bread" })]);
    expect(ok.json().fields.find((f: { id: string }) => f.id === "base-description/medium-description")).toMatchObject({ value: "Pan", copy: true, translations: { en: "Bread" } });

    const lang = await api("PATCH", DESC, [...authed(), [company()], [], profile], { values: { "medium-description@de": "Brot" } });
    expect(lang.json().error).toMatchObject({ code: "unknown_language", message: expect.stringContaining("en, fr") });
    const notCopy = await api("PATCH", url, [...authed(), [company()], []], { values: { [`${NAME}@en`]: "x" } });
    expect(notCopy.json().error.code).toBe("not_translatable");
  });

  test("an unknown property in the body is rejected, not ignored", async () => {
    const res = await api("PATCH", url, authed(), { statuss: "done" });
    expect(res.statusCode).toBe(400);
  });

  test("If-Match: a stale ETag is 412, the current one passes", async () => {
    const { etagOf } = await import("../src/api/write.js");
    const row = progress({ status: "done", values: { "exact-public-name": "Pan" } });
    const stale = await api("PATCH", url, [...authed(), [company()], [row]], { status: "pending" }, { "if-match": '"0000"' });
    expect(stale.statusCode).toBe(412);
    expect(stale.json().error.code).toBe("precondition_failed");
    expect(changeRows()).toHaveLength(0);
    const ok = await api("PATCH", url, [...authed(), ...patchQueue(row)], { status: "pending" }, { "if-match": etagOf({ status: "done", note: null, values: { "exact-public-name": "Pan" } }) });
    expect(ok.statusCode, ok.body).toBe(200);
  });

  test("Idempotency-Key: the same request again gets the stored answer without writing; another body is 422", async () => {
    const headers = { "idempotency-key": "abc" };
    const first = await api("PATCH", url, [...authed(), [], ...patchQueue(progress()), []], { status: "done" }, headers);
    expect(first.statusCode, first.body).toBe(200);
    const stored = rows("requestHash")[0]!;
    expect(stored).toMatchObject({ userId: U, key: "abc" });
    inserts.splice(0);
    const row = { ...stored, createdAt: new Date() };
    const again = await api("PATCH", url, [...authed(), [row]], { status: "done" }, headers);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(first.json());
    expect(again.headers.etag).toBe(first.headers.etag);
    expect(changeRows()).toHaveLength(0);
    expect(rows("requestHash")).toHaveLength(0);
    const other = await api("PATCH", url, [...authed(), [row]], { status: "na" }, headers);
    expect(other.statusCode).toBe(422);
    expect(other.json().error.code).toBe("idempotency_key_reused");
  });

  test("an OAuth token with write access reaches the person's companies and is logged as a connection", async () => {
    const oauth = keyRow({ tenantId: null, name: "Claude (conector)" });
    const res = await api("PATCH", `/companies/${TENANT_B}/tasks/${NAP}`, [...authed(oauth), [company(TENANT_A), company(TENANT_B)], [{ id: "conn1", name: "Claude" }], [], [], [], [company(TENANT_A), company(TENANT_B)], [], []], { status: "done" });
    expect(res.statusCode, res.body).toBe(200);
    expect(changeRows()[0]).toMatchObject({ tenantId: TENANT_B, actorType: "connection", actorId: "conn1", actorLabel: "Claude" });
  });

  test("a company whose owner's plan has no API is 402", async () => {
    expect((await api("PATCH", url, authed(keyRow(), free), { status: "done" })).statusCode).toBe(402);
  });
});

describe("PUT field and PATCH section", () => {
  test("PUT a field by its global id or name sets it", async () => {
    for (const ref of [encodeURIComponent(NAME), "business.nap.exact_public_name"]) {
      inserts.splice(0);
      const res = await api("PUT", `/companies/${TENANT_A}/fields/${ref}`, [...authed(), ...patchQueue(progress())], { value: "Pan" });
      expect(res.statusCode, res.body).toBe(200);
      expect(changeRows()).toEqual([expect.objectContaining({ kind: "value", fieldId: NAME, newValue: "Pan" })]);
      expect(res.json().fields.find((f: { id: string }) => f.id === NAME)).toMatchObject({ name: "business.nap.exact_public_name" });
    }
  });

  test("PATCH a section updates several tasks; a task from another section or a bad field is 400", async () => {
    const ok = await api("PATCH", `/companies/${TENANT_A}/sections/business`, [...authed(), [company()], [progress()], [], [], [progress({ itemId: "legal-identity" })], [], [], [company()], [], []], {
      tasks: { [NAP]: { status: "done" }, "legal-identity": { note: "listo" } },
    });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(changeRows()).toHaveLength(2);
    expect(ok.json()).toMatchObject({ id: "business", tasks: expect.arrayContaining([expect.objectContaining({ id: NAP })]) });

    const wrong = await api("PATCH", `/companies/${TENANT_A}/sections/business`, [...authed(), [company()]], { tasks: { "own-domain": { status: "done" } } });
    expect(wrong.json().error.code).toBe("unknown_task");
    const bad = await api("PATCH", `/companies/${TENANT_A}/sections/business`, [...authed(), [company()], [progress()], [], [], [progress()]], { tasks: { [NAP]: { status: "done" }, "legal-identity": { values: { nope: "x" } } } });
    expect(bad.json().error.code).toBe("unknown_field");
  });

  test("GET a task carries its ETag; GET a section lists values and status per task", async () => {
    const t = await api("GET", `/companies/${TENANT_A}/tasks/${NAP}`, [...authed(), [company()], [progress()], []]);
    expect(t.headers.etag).toBeTruthy();
    const s = await api("GET", `/companies/${TENANT_A}/sections/business`, [...authed(), [company()], [progress({ status: "done", values: { "exact-public-name": "Pan" } })], []]);
    expect(s.statusCode, s.body).toBe(200);
    expect(s.json().tasks.find((x: { id: string }) => x.id === NAP)).toMatchObject({ status: "done", values: { "exact-public-name": "Pan" } });
  });

  test("the OpenAPI documents have the write routes in both languages", async () => {
    const en = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json();
    const es = (await app.inject({ method: "GET", url: "/api/v1/openapi.es.json" })).json();
    for (const [path, method] of [["/api/v1/companies/{id}/tasks/{taskId}", "patch"], ["/api/v1/companies/{id}/fields/{field}", "put"], ["/api/v1/companies/{id}/sections/{section}", "patch"]] as const) {
      expect(en.paths[path][method].summary).toMatch(/^(Update|Set)/);
      expect(es.paths[path][method].summary).toMatch(/^(Actualiza|Fija)/);
    }
  });
});

describe("MCP write tools", () => {
  const call = (queued: unknown[][], name: string, args: object) => {
    results.push(...queued);
    return app.inject({
      method: "POST",
      url: "/api/mcp",
      headers: { ...bearer, accept: "application/json, text/event-stream", "content-type": "application/json" },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    });
  };

  test("set_fields saves values, set_task_status the status, get_section reads them", async () => {
    const set = await call([...authed(), ...patchQueue(progress())], "set_fields", { company_id: TENANT_A, task: "business.nap", values: { "business.nap.exact_public_name": "Pan" } });
    expect(set.json().result.isError).toBeUndefined();
    expect(JSON.parse(set.json().result.content[0].text)).toMatchObject({ id: NAP });
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "value", fieldId: NAME, newValue: "Pan" })]);
    inserts.splice(0);
    await call([...authed(), ...patchQueue(progress())], "set_task_status", { company_id: TENANT_A, task: NAP, status: "done", note: "ok" });
    expect(changeRows().map((r) => r.kind)).toEqual(["status", "note"]);
    const sec = await call([...authed(), [company()], [progress({ status: "done" })], []], "get_section", { company_id: TENANT_A, section: "business" });
    expect(JSON.parse(sec.json().result.content[0].text).tasks[0]).toHaveProperty("status");
  });

  test("a read-only key gets an English error from a write tool", async () => {
    const res = await call(authed(keyRow({ scopes: ["read"] })), "set_fields", { company_id: TENANT_A, task: NAP, values: { x: "y" } });
    expect(res.json().result).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/only read/) }] });
  });
});

describe("portal: company API keys", () => {
  const stored = { id: KEY, name: "CI", prefix: "dsk_live_abc", keyHash: "x", scopes: ["read", "write"], tenantId: TENANT_A, userId: U, createdBy: U, lastUsedAt: null, expiresAt: null, revokedAt: null, createdAt: new Date() };

  test("an owner or editor creates a key (secret shown once) on a plan with the API; free is 402; 20 active is 409", async () => {
    const res = await portal("POST", `/companies/${TENANT_A}/api-keys`, [[{ role: "editor" }], [{ id: U, role: "member" }], [pro], [{ n: 0 }], [stored]], { name: "CI", write: true });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().secret).toMatch(/^dsk_live_/);
    expect(res.json().key).toMatchObject({ scopes: ["read", "write"], createdBy: { id: U, email: "jose@example.com" } });
    expect(res.json().key).not.toHaveProperty("keyHash");
    expect(rows("keyHash")[0]).toMatchObject({ tenantId: TENANT_A, createdBy: U, userId: U, scopes: ["read", "write"] });
    const noApi = await portal("POST", `/companies/${TENANT_A}/api-keys`, [[{ role: "owner" }], [{ id: U, role: "member" }], [free]], { name: "CI", write: false });
    expect(noApi.statusCode).toBe(402);
    const many = await portal("POST", `/companies/${TENANT_A}/api-keys`, [[{ role: "owner" }], [{ id: U, role: "member" }], [pro], [{ n: 20 }]], { name: "CI", write: false });
    expect(many.statusCode).toBe(409);
    expect((await portal("POST", `/companies/${TENANT_A}/api-keys`, [[]], { name: "CI", write: false })).statusCode).toBe(403);
  });

  test("lists the company's keys with who created them; revoke is 204, an unknown key 404", async () => {
    const list = await portal("GET", `/companies/${TENANT_A}/api-keys`, [[{ role: "owner" }], [{ key: stored, by: { id: U, email: "jose@example.com" } }, { key: { ...stored, id: "k2" }, by: { id: null, email: null } }]]);
    expect(list.json()).toEqual([expect.objectContaining({ id: KEY, createdBy: { id: U, email: "jose@example.com" } }), expect.objectContaining({ id: "k2", createdBy: null })]);
    expect(list.json()[0]).not.toHaveProperty("companyIds");
    expect((await portal("DELETE", `/companies/${TENANT_A}/api-keys/${KEY}`, [[{ role: "editor" }], [{ id: KEY }]])).statusCode).toBe(204);
    expect((await portal("DELETE", `/companies/${TENANT_A}/api-keys/${KEY}`, [[{ role: "owner" }], []])).statusCode).toBe(404);
  });

  test("the old user-level routes are gone", async () => {
    expect((await portal("GET", "/api-keys", [])).statusCode).toBe(404);
  });

  test("removing a member revokes the keys they created; archiving the company revokes all of its keys", async () => {
    const leave = await portal("DELETE", `/companies/${TENANT_A}/members/${U}`, [[{ userId: U }, { userId: U2 }], [], []]);
    expect(leave.statusCode, leave.body).toBe(204);
    expect(updates).toEqual([expect.objectContaining({ revokedAt: expect.any(Date) })]);
    updates.splice(0);
    const archive = await portal("DELETE", `/companies/${TENANT_A}`, [[{ role: "owner" }], [], [], [], []]);
    expect(archive.statusCode, archive.body).toBe(204);
    expect(updates.filter((u) => u.revokedAt)).toHaveLength(1);
    expect(updates.some((u) => u.paused === true)).toBe(true);
  });
});

describe("portal: change history and undo", () => {
  const change = { id: CHANGE, tenantId: TENANT_A, at: new Date("2026-12-12T10:00:00Z"), actorType: "key", actorId: KEY, actorLabel: "CI", taskId: NAP, fieldId: NAME, kind: "value", oldValue: "Pan", newValue: "Pan de Luz", undoneAt: null };

  test("lists newest first with task and field names; members only", async () => {
    const res = await portal("GET", `/companies/${TENANT_A}/changes?limit=10&before=2026-12-13T00:00:00Z`, [[{ role: "editor" }], [{ id: U, role: "member" }], [pro], [change, { ...change, id: "c2", kind: "status", fieldId: null, oldValue: "pending", newValue: "done" }]]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()[0]).toEqual({
      id: CHANGE,
      at: "2026-12-12T10:00:00.000Z",
      actor: { type: "key", id: KEY, label: "CI" },
      taskId: NAP,
      taskName: "business.nap",
      fieldId: NAME,
      fieldName: "business.nap.exact_public_name",
      kind: "value",
      oldValue: "Pan",
      newValue: "Pan de Luz",
      undoneAt: null,
    });
    expect(res.json()[1]).toMatchObject({ fieldId: null, fieldName: null });
    expect((await portal("GET", `/companies/${TENANT_A}/changes?limit=500`, [])).statusCode).toBe(400);
    expect((await portal("GET", `/companies/${TENANT_A}/changes`, [[]])).statusCode).toBe(403);
  });

  test("undo puts the old value back while the field still holds the change; changed_since and already_undone are 409", async () => {
    const ok = await portal("POST", `/companies/${TENANT_A}/changes/${CHANGE}/undo`, [[{ role: "owner" }], [change], [progress({ values: { "exact-public-name": "Pan de Luz", other: "x" } })], [], []]);
    expect(ok.statusCode, ok.body).toBe(204);
    expect(upserts()[0]).toMatchObject({ values: { "exact-public-name": "Pan", other: "x" }, updatedBy: U });
    expect(updates.at(-1)).toMatchObject({ undoneAt: expect.any(Date), undoneBy: U });

    const since = await portal("POST", `/companies/${TENANT_A}/changes/${CHANGE}/undo`, [[{ role: "owner" }], [change], [progress({ values: { "exact-public-name": "Otro" } })]]);
    expect(since.statusCode).toBe(409);
    expect(since.json().error.code).toBe("changed_since");
    const done = await portal("POST", `/companies/${TENANT_A}/changes/${CHANGE}/undo`, [[{ role: "owner" }], [{ ...change, undoneAt: new Date() }]]);
    expect(done.json().error.code).toBe("already_undone");
    expect((await portal("POST", `/companies/${TENANT_A}/changes/${CHANGE}/undo`, [[{ role: "owner" }], []])).statusCode).toBe(404);
  });

  test("undoing a status or a note restores it; undoing a first value clears the field", async () => {
    inserts.splice(0);
    await portal("POST", `/companies/${TENANT_A}/changes/${CHANGE}/undo`, [[{ role: "owner" }], [{ ...change, kind: "status", fieldId: null, oldValue: "pending", newValue: "done" }], [progress({ status: "done" })], [], []]);
    expect(upserts()[0]).toMatchObject({ status: "pending" });
    inserts.splice(0);
    await portal("POST", `/companies/${TENANT_A}/changes/${CHANGE}/undo`, [[{ role: "owner" }], [{ ...change, oldValue: null }], [progress({ values: { "exact-public-name": "Pan de Luz" } })], [], []]);
    expect(upserts()[0]).toMatchObject({ values: {} });
  });
});

describe("OAuth with write access, per person", () => {
  const CLIENT = "00000000-0000-4000-8000-0000000000c9";
  const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
  const challenge = createHash("sha256").update("v".repeat(50)).digest("base64url");
  const client = { id: CLIENT, name: "Claude", redirectUris: [REDIRECT], createdAt: new Date() };

  test("approve takes no company list: the code is stored with the write choice only", async () => {
    const body = { client_id: CLIENT, redirect_uri: REDIRECT, code_challenge: challenge, write: true };
    const res = await portal("POST", "/oauth/authorize/approve", [[client], []], body);
    expect(res.statusCode, res.body).toBe(200);
    expect(rows("codeChallenge")[0]).toMatchObject({ userId: U, write: true });
    expect(rows("codeChallenge")[0]).not.toHaveProperty("companyIds");
    inserts.splice(0);
    await portal("POST", "/oauth/authorize/approve", [[client], []], { ...body, write: undefined });
    expect(rows("codeChallenge")[0]).toMatchObject({ write: false });
  });

  test("the token carries the write scope and issues a read+write key; connections list scopes", async () => {
    const code = { clientId: CLIENT, userId: U, redirectUri: REDIRECT, codeChallenge: challenge, write: true, expiresAt: new Date(Date.now() + 60_000) };
    results.push([code], [{ name: "Claude" }], [{ id: "k9" }], []);
    const res = await app.inject({ method: "POST", url: "/api/oauth/token", payload: { grant_type: "authorization_code", code: "c", client_id: CLIENT, redirect_uri: REDIRECT, code_verifier: "v".repeat(50) } });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().scope).toBe("read write");
    expect(rows("keyHash")[0]).toMatchObject({ scopes: ["read", "write"], createdBy: U });
    const list = await portal("GET", "/oauth/connections", [[{ id: "n1", name: "Claude", write: false, createdAt: new Date(), lastUsedAt: null }, { id: "n2", name: "ChatGPT", write: true, createdAt: new Date(), lastUsedAt: null }]]);
    expect(list.json().map((c: { scopes: string[] }) => c.scopes)).toEqual([["read"], ["read", "write"]]);
    expect(list.json()[0]).not.toHaveProperty("companyIds");
  });
});
