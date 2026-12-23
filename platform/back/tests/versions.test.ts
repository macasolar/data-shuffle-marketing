// History from the portal, retention, versions (snapshot, diff, restore), the purge, the automatic versions, and the
// v1 / MCP versions. Same mock database as api-writes.test.ts: each awaited query takes the next queued result, and
// `where` conditions are recorded so the retention window can be checked. Real SQL runs in the dev smoke.
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const results: unknown[][] = [];
const inserts: Record<string, unknown>[][] = [];
const updates: Record<string, unknown>[] = [];
const wheres: unknown[] = [];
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
            : prop === "where"
              ? (w: unknown) => (wheres.push(w), chain)
              : () => chain,
  apply: () => chain,
});
vi.mock("../src/db/client.js", () => ({ getDb: () => chain, getPool: () => ({ query: async () => ({ rows: [] }) }) }));
vi.mock("../src/webhooks/webhooks.js", async (orig) => ({ ...(await orig<typeof import("../src/webhooks/webhooks.js")>()), emit: vi.fn(async () => {}) }));
vi.mock("../src/media/checklist-files.js", async (orig) => ({ ...(await orig<typeof import("../src/media/checklist-files.js")>()), eraseChecklistFile: vi.fn(async () => {}) }));
vi.mock("../src/engine/engine.js", async (orig) => ({ ...(await orig<typeof import("../src/engine/engine.js")>()), createJob: vi.fn(async () => ({ id: "00000000-0000-4000-8000-0000000000c1", status: "queued" })) }));

const { buildApp } = await import("../src/app.js");
const { emit } = await import("../src/webhooks/webhooks.js");
const { eraseChecklistFile } = await import("../src/media/checklist-files.js");
const { createJob } = await import("../src/engine/engine.js");
const history = await import("../src/api/history.js");
const { makeDeps, TENANT_A } = await import("./fakes.js");

const U = "00000000-0000-4000-8000-0000000000a1";
const KEY = "00000000-0000-4000-8000-0000000000b1";
const JOB = "00000000-0000-4000-8000-0000000000c1";
const V1 = "00000000-0000-4000-8000-0000000000e1";
const V2 = "00000000-0000-4000-8000-0000000000e2";
const F1 = "00000000-0000-4000-8000-0000000000f1";
const at = new Date("2026-12-10T10:00:00Z");
const limits = { maxCompanies: 3, maxPeople: 6, api: true, mcp: true, apiDailyRequests: 100, ai: true, historyDays: 365 };
const planRow = (id: string, historyDays: number | null) => ({ id, name: id, priceUsd: 0, limits: { ...limits, historyDays }, status: "active", periodEnd: null });
const pro = planRow("pro", 365);
const free = planRow("free", 30);
const agency = planRow("agencia", null);
const owner = [{ id: U, role: "member" }];
const company = (role = "owner") => ({ id: TENANT_A, name: "Panadería Luz", role });
const NAP = "business-nap";
const NAME = "exact-public-name";
const keyRow = (scopes = ["read", "write"]) => ({ key: { id: KEY, name: "CI", tenantId: TENANT_A, scopes, revokedAt: null, expiresAt: null }, user: { id: U, role: "member" } });
const authed = (key = keyRow()) => [[key], owner, [pro], [{ requests: 1 }], []];
const bearer = { authorization: "Bearer dsk_live_test-secret" };

type Snap = import("../src/db/schema.js").VersionSnapshot;
const snap = (over: Partial<Snap> = {}): Snap => ({ progress: [], files: [], context: "", decisions: [], ...over });
const version = (over: Record<string, unknown> = {}) => ({ id: V1, tenantId: TENANT_A, name: "Antes de cambiar", kind: "manual", createdBy: U, createdAt: at, snapshot: snap(), ...over });
/** snapshotOf: progress, files, tenant settings, decisions. */
const snapQueue = (s: Snap = snap()) => [s.progress, s.files, [{ settings: s.context ? { businessContext: s.context } : {} }], s.decisions ?? []];
const cutoffQueue = (plan: object = pro) => [owner, [plan]];
const versionInsert = (kind = "manual") => [{ id: V2, name: "x", kind, createdAt: at }];
const changeRows = () => inserts.flat().filter((r) => "kind" in r && "actorType" in r);
const versionRows = () => inserts.flat().filter((r) => "snapshot" in r);

let app: FastifyInstance;
let member: string;
let memberT: string; // a token scoped to the company: every request first checks the membership
beforeAll(async () => {
  process.env.NODE_ENV = "test";
  app = await buildApp({ deps: () => makeDeps().deps, jwtSecret: "test-secret-not-real" });
  await app.ready();
  member = app.jwt.sign({ id: U, email: "jose@example.com", role: "member", tenantId: null });
  memberT = app.jwt.sign({ id: U, email: "jose@example.com", role: "member", tenantId: TENANT_A });
});
afterAll(() => app.close());
beforeEach(() => {
  results.splice(0);
  inserts.splice(0);
  updates.splice(0);
  wheres.splice(0);
  vi.mocked(emit).mockClear();
  vi.mocked(eraseChecklistFile).mockClear();
  vi.mocked(createJob).mockClear();
});

const portal = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, queued: unknown[][], payload?: object) => {
  results.push(...queued);
  return app.inject({ method, url: `/api${url}`, payload, headers: { authorization: `Bearer ${member}` } });
};
const checklist = (method: "PUT" | "DELETE", url: string, queued: unknown[][], payload?: object) => {
  results.push([{ tenantId: TENANT_A }], ...queued);
  return app.inject({ method, url: `/api${url}`, payload, headers: { authorization: `Bearer ${memberT}` } });
};
const api = (method: "GET" | "POST", url: string, queued: unknown[][], payload?: object) => {
  results.push(...queued);
  return app.inject({ method, url: `/api/v1${url}`, payload, headers: bearer });
};
/** Every Date a recorded `where` compares against (the retention cutoff). */
const datesIn = (w: unknown, out: Date[] = []): Date[] => {
  const o = w as { queryChunks?: unknown[]; value?: unknown; constructor?: { name?: string } };
  if (o instanceof Date) out.push(o);
  else if (o?.queryChunks) o.queryChunks.forEach((c) => datesIn(c, out));
  else if (o?.constructor?.name === "Param" && o.value instanceof Date) out.push(o.value);
  return out;
};
const daysAgo = (d: Date) => Math.round((Date.now() - d.getTime()) / 86_400_000);

describe("portal saves write history", () => {
  const put = (queued: unknown[][], body: object) => checklist("PUT", `/checklist/${NAP}`, queued, { tenantId: TENANT_A, ...body });
  const row = { itemId: NAP, status: "pending", note: null, values: {}, updatedAt: at };

  test("only the fields that changed become rows, with the person as actor; a field left out of a whole-values save is a removal", async () => {
    const old = { status: "pending", note: null, values: { [NAME]: "Pan", "main-phone": "111" } };
    const res = await put([[old], [row], []], { status: "done", values: { [NAME]: "Pan", "main-phone": "222", "whatsapp-number": "333" } });
    expect(res.statusCode, res.body).toBe(200);
    expect(changeRows()).toEqual([
      expect.objectContaining({ kind: "status", oldValue: "pending", newValue: "done", actorType: "user", actorId: U, actorLabel: "jose@example.com", tenantId: TENANT_A, taskId: NAP }),
      expect.objectContaining({ kind: "value", fieldId: `${NAP}/main-phone`, oldValue: "111", newValue: "222" }),
      expect.objectContaining({ kind: "value", fieldId: `${NAP}/whatsapp-number`, oldValue: null, newValue: "333" }),
    ]);
    inserts.splice(0);
    await put([[old], [row], []], { values: { [NAME]: "Pan" } });
    expect(changeRows().map((r) => [r.fieldId, r.oldValue, r.newValue])).toEqual([[`${NAP}/main-phone`, "111", null]]);
  });

  test("saving the same data writes no history", async () => {
    const res = await put([[{ status: "done", note: "ok", values: { [NAME]: "Pan" } }], [row]], { status: "done", note: " ok ", values: { [NAME]: " Pan " } });
    expect(res.statusCode, res.body).toBe(200);
    expect(changeRows()).toHaveLength(0);
  });

  test("ai: more than one changed field saves a before_ai_apply version first; one field does not", async () => {
    const two = await put([[{ status: "pending", note: null, values: {} }], ...snapQueue(), versionInsert("before_ai_apply"), [row], []], { ai: true, values: { [NAME]: "Pan", "main-phone": "1" } });
    expect(two.statusCode, two.body).toBe(200);
    expect(versionRows()).toEqual([expect.objectContaining({ kind: "before_ai_apply", createdBy: U, snapshot: snap() })]);
    expect(emit).toHaveBeenCalledWith(TENANT_A, "version.created", expect.objectContaining({ kind: "before_ai_apply" }));
    inserts.splice(0);
    const one = await put([[{ status: "pending", note: null, values: {} }], [row], []], { ai: true, values: { [NAME]: "Pan" } });
    expect(one.statusCode).toBe(200);
    expect(versionRows()).toHaveLength(0);
    expect(changeRows()).toHaveLength(1);
  });

  test("the context and files of the portal are recorded", async () => {
    const ctx = await checklist("PUT", "/checklist/context", [[{ settings: { businessContext: "viejo" } }], [], []], { tenantId: TENANT_A, context: "nuevo" });
    expect(ctx.statusCode, ctx.body).toBe(200);
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "context", taskId: "context", oldValue: "viejo", newValue: "nuevo", actorType: "user" })]);
    inserts.splice(0);
    const same = await checklist("PUT", "/checklist/context", [[{ settings: { businessContext: "nuevo" } }]], { tenantId: TENANT_A, context: "nuevo" });
    expect(same.statusCode).toBe(200);
    expect(changeRows()).toHaveLength(0);
    const del = await checklist("DELETE", "/checklist/files/" + F1, [[{ id: F1, tenantId: TENANT_A, itemId: "logo-variants", fieldId: "square-symbol", name: "logo.png" }], [], []]);
    expect(del.statusCode, del.body).toBe(204);
    expect(updates).toContainEqual({ deletedAt: expect.any(Date) });
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "file", fieldId: "logo-variants/square-symbol", oldValue: "logo.png", newValue: null, actorType: "user" })]);
  });
});

describe("retention", () => {
  test("the window is the company owner's plan: free 30 days, paid 1 year, agency none", async () => {
    const now = Date.now();
    results.push(...cutoffQueue(free), ...cutoffQueue(pro), ...cutoffQueue(agency), [], [{ id: U, role: "platform_admin" }]);
    expect(daysAgo((await history.historyCutoff(TENANT_A, now))!)).toBe(30);
    expect(daysAgo((await history.historyCutoff(TENANT_A, now))!)).toBe(365);
    expect(await history.historyCutoff(TENANT_A, now)).toBeNull();
    // a company without an owner is treated as free
    expect(daysAgo((await history.historyCutoff(TENANT_A, now))!)).toBe(30);
  });

  test("GET changes and versions hide rows older than the window; actor filter is accepted", async () => {
    const res = await portal("GET", `/companies/${TENANT_A}/changes?actor=user`, [[{ role: "editor" }], ...cutoffQueue(free), []]);
    expect(res.statusCode, res.body).toBe(200);
    expect(wheres.flatMap((w) => datesIn(w)).map(daysAgo)).toContain(30);
    expect((await portal("GET", `/companies/${TENANT_A}/changes?actor=robot`, [])).statusCode).toBe(400);
    wheres.splice(0);
    await portal("GET", `/companies/${TENANT_A}/versions`, [[{ role: "editor" }], ...cutoffQueue(pro), []]);
    expect(wheres.flatMap((w) => datesIn(w)).map(daysAgo)).toContain(365);
    wheres.splice(0);
    await portal("GET", `/companies/${TENANT_A}/versions`, [[{ role: "owner" }], ...cutoffQueue(agency), []]);
    expect(wheres.flatMap((w) => datesIn(w))).toHaveLength(0);
  });

  test("the purge deletes past the window, and erases a soft-deleted file only when no kept version references it", async () => {
    const files = [{ id: F1, tenantId: TENANT_A, path: "a/f1" }, { id: V2, tenantId: TENANT_A, path: "a/f2" }];
    results.push([{ id: TENANT_A }], ...cutoffQueue(free), [{ id: "c1" }, { id: "c2" }], [{ id: "v0" }], files, [], [{ id: V1 }]);
    expect(await history.purgeHistory()).toEqual({ rows: 3, files: 1 });
    expect(eraseChecklistFile).toHaveBeenCalledTimes(1);
    expect(eraseChecklistFile).toHaveBeenCalledWith(files[0]);
    // an agency company keeps everything: nothing is deleted for it
    results.push([{ id: TENANT_A }], ...cutoffQueue(agency), []);
    expect(await history.purgeHistory()).toEqual({ rows: 0, files: 0 });
  });
});

describe("portal versions", () => {
  const url = `/companies/${TENANT_A}/versions`;

  test("list: newest first with who made it; members only", async () => {
    const res = await portal("GET", url, [[{ role: "editor" }], ...cutoffQueue(), [{ id: V1, name: "Mensual 2026-12", kind: "monthly", createdAt: at, by: { id: null, email: null } }, { id: V2, name: "A mano", kind: "manual", createdAt: at, by: { id: U, email: "jose@example.com" } }]]);
    expect(res.json()).toEqual([
      { id: V1, name: "Mensual 2026-12", kind: "monthly", createdAt: "2026-12-10T10:00:00.000Z", createdBy: null },
      { id: V2, name: "A mano", kind: "manual", createdAt: "2026-12-10T10:00:00.000Z", createdBy: { id: U, email: "jose@example.com" } },
    ]);
    expect((await portal("GET", url, [[]])).statusCode).toBe(403);
  });

  test("create: the snapshot holds every progress row, file ids and the context; 201 with the person; 200 manual versions max", async () => {
    const s = snap({ progress: [{ itemId: NAP, status: "done", note: "n", values: { [NAME]: "Pan" } }], files: [{ id: F1, itemId: "logo-variants", fieldId: "square-symbol", name: "logo.png" }], context: "Panadería" });
    const res = await portal("POST", url, [[{ role: "editor" }], [{ n: 3 }], ...snapQueue(s), [{ id: V2, name: "Antes del cambio", kind: "manual", createdAt: at }], [{ id: U, email: "jose@example.com" }]], { name: "  Antes del cambio " });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toEqual({ id: V2, name: "Antes del cambio", kind: "manual", createdAt: "2026-12-10T10:00:00.000Z", createdBy: { id: U, email: "jose@example.com" } });
    expect(versionRows()).toEqual([{ tenantId: TENANT_A, name: "Antes del cambio", kind: "manual", createdBy: U, snapshot: s }]);
    expect(emit).toHaveBeenCalledWith(TENANT_A, "version.created", { id: V2, name: "Antes del cambio", kind: "manual" });
    const full = await portal("POST", url, [[{ role: "owner" }], [{ n: 200 }]], { name: "otra" });
    expect(full.statusCode).toBe(409);
    expect(full.json().error.code).toBe("too_many_versions");
    expect((await portal("POST", url, [[{ role: "owner" }]], { name: "" })).statusCode).toBe(400);
  });

  const old = snap({ progress: [{ itemId: NAP, status: "pending", note: null, values: { [NAME]: "Viejo" } }, { itemId: "media-kit", status: "pending", note: null, values: { "logo-usage": "Reglas viejas" } }], files: [{ id: F1, itemId: "logo-variants", fieldId: "square-symbol", name: "logo.png" }], context: "antes" });
  const now = snap({ progress: [{ itemId: NAP, status: "done", note: null, values: { [NAME]: "Nuevo", "main-phone": "1" } }, { itemId: "media-kit", status: "pending", note: null, values: {} }], files: [], context: "ahora" });

  test("diff against the current state: sections with Spanish names, kit and context as pseudo-sections", async () => {
    const res = await portal("GET", `${url}/${V1}/diff`, [[{ role: "editor" }], ...cutoffQueue(), [version({ snapshot: old })], ...snapQueue(now)]);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.from).toEqual({ id: V1, name: "Antes de cambiar", createdAt: "2026-12-10T10:00:00.000Z" });
    expect(body.to).toBeNull();
    expect(body.sections.map((s: { sectionId: string }) => s.sectionId)).toEqual(expect.arrayContaining(["business", "brand", "context"]));
    expect(body.sections.slice(-2).map((s: { sectionId: string }) => s.sectionId)).toEqual(["brand", "context"]);
    const by = Object.fromEntries(body.sections.map((s: { sectionId: string; items: unknown[] }) => [s.sectionId, s]));
    expect(by.business.sectionName).toBe("Negocio y marca");
    expect(by.business.items).toContainEqual({ taskId: NAP, taskName: "Datos de contacto oficiales: nombre, dirección (si aplica), teléfono, correo y sitio web", fieldId: null, fieldName: null, kind: "status", before: "pending", after: "done" });
    expect(by.business.items).toContainEqual(expect.objectContaining({ kind: "value", fieldId: `${NAP}/${NAME}`, fieldName: "Nombre público exacto", before: "Viejo", after: "Nuevo" }));
    expect(by.brand.sectionName).toBe("Kit de marca");
    expect(by.brand.items).toEqual([expect.objectContaining({ taskId: "media-kit", kind: "kit", fieldId: "media-kit/logo-usage", before: "Reglas viejas", after: null })]);
    expect(by.context.items).toEqual([{ taskId: "context", taskName: "Contexto del negocio", fieldId: null, fieldName: null, kind: "context", before: "antes", after: "ahora" }]);
    const file = Object.values(by).flatMap((s) => (s as { items: { kind: string }[] }).items).find((i) => i.kind === "file");
    expect(file).toMatchObject({ taskId: "logo-variants", fieldId: "logo-variants/square-symbol", before: "logo.png", after: null });
    expect((await portal("GET", `${url}/${V1}/diff?to=nope`, [[{ role: "editor" }]])).statusCode).toBe(400);
  });

  test("diff between two versions names both", async () => {
    const res = await portal("GET", `${url}/${V1}/diff?to=${V2}`, [[{ role: "owner" }], ...cutoffQueue(), [version({ snapshot: old })], ...cutoffQueue(), [version({ id: V2, name: "Después", snapshot: old })]]);
    expect(res.json()).toMatchObject({ from: { id: V1 }, to: { id: V2, name: "Después" }, sections: [] });
  });

  test("restore is for owners: an editor is 403 with the Spanish message and nothing is written", async () => {
    const res = await portal("POST", `${url}/${V1}/restore`, [[{ role: "editor" }]], {});
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toEqual({ code: "owner_required", message: "Solo los dueños pueden restaurar una versión." });
    expect(inserts).toHaveLength(0);
  });

  test("restore: a before_restore version first, then every difference as a user change, soft-deleted files back", async () => {
    // order of queries: owner role, cutoff, version, lock, current snapshot, before_restore snapshot + insert, file undelete, context (select, update, change), progress upsert + changes, file change
    const res = await portal("POST", `${url}/${V1}/restore`, [[{ role: "owner" }], ...cutoffQueue(), [version({ snapshot: old })], [], ...snapQueue(now), ...snapQueue(now), versionInsert("before_restore"), [{ id: F1 }], [{ settings: { businessContext: "ahora" } }], [], [], [], [], [], [], [], [], []], {});
    expect(res.statusCode, res.body).toBe(200);
    // status, 2 values (NAP), main-phone removal, kit value, file, context
    expect(res.json()).toEqual({ changed: 6 });
    expect(versionRows()).toEqual([expect.objectContaining({ kind: "before_restore", name: "Antes de restaurar «Antes de cambiar»", createdBy: U, snapshot: now })]);
    expect(versionRows()[0]!.snapshot).toEqual(now);
    expect(updates).toContainEqual({ deletedAt: null });
    const rows = changeRows();
    expect(rows.every((r) => r.actorType === "user" && r.actorLabel === "jose@example.com")).toBe(true);
    expect(rows).toContainEqual(expect.objectContaining({ kind: "context", oldValue: "ahora", newValue: "antes" }));
    expect(rows).toContainEqual(expect.objectContaining({ kind: "status", taskId: NAP, oldValue: "done", newValue: "pending" }));
    expect(rows).toContainEqual(expect.objectContaining({ kind: "value", taskId: NAP, fieldId: `${NAP}/${NAME}`, oldValue: "Nuevo", newValue: "Viejo" }));
    expect(rows).toContainEqual(expect.objectContaining({ kind: "value", taskId: NAP, fieldId: `${NAP}/main-phone`, oldValue: "1", newValue: null }));
    expect(rows).toContainEqual(expect.objectContaining({ kind: "file", fieldId: "logo-variants/square-symbol", oldValue: null, newValue: "logo.png" }));
    const upserts = inserts.flat().filter((r) => "itemId" in r);
    expect(upserts).toContainEqual(expect.objectContaining({ itemId: NAP, status: "pending", values: { [NAME]: "Viejo" }, updatedBy: U }));
    expect(emit).toHaveBeenCalledWith(TENANT_A, "version.created", expect.objectContaining({ kind: "before_restore" }));
  });

  test("restore of one section changes only that section", async () => {
    const res = await portal("POST", `${url}/${V1}/restore`, [[{ role: "owner" }], ...cutoffQueue(), [version({ snapshot: old })], [], ...snapQueue(now), ...snapQueue(now), versionInsert("before_restore"), [{ settings: { businessContext: "ahora" } }], [], []], { section: "context" });
    expect(res.json()).toEqual({ changed: 1 });
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "context", newValue: "antes" })]);
    expect(inserts.flat().filter((r) => "itemId" in r)).toHaveLength(0);
    expect((await portal("POST", `${url}/${V1}/restore`, [[{ role: "owner" }], ...cutoffQueue(), [version()]], { section: "nope" })).statusCode).toBe(404);
  });

  test("pure diff: nothing differs, nothing to list", () => {
    expect(history.diffSnapshots(old, old)).toEqual([]);
  });
});

describe("automatic versions", () => {
  const jobRow = { id: JOB, tenantId: TENANT_A, workflowId: "presence-fields", status: "succeeded", error: null, createdAt: at, input: { item: NAP } };
  const patchQueue = [[company()], [], [], [], [company()], [], []];

  test("before a plan starts (API)", async () => {
    const res = await api("POST", `/companies/${TENANT_A}/plan`, [...authed(), [company()], owner, [pro], ...snapQueue(), versionInsert("before_plan"), [], [], []]);
    expect(res.statusCode, res.body).toBe(202);
    expect(versionRows()).toEqual([expect.objectContaining({ kind: "before_plan", createdBy: U })]);
    expect(createJob).toHaveBeenCalled();
  });

  test("before applying AI text to more than one field (API); one field saves none", async () => {
    const campos = (n: number) => ({ campos: [{ campo: NAME, texto: "A", limite: 80, nota: "" }, { campo: "main-phone", texto: "B", limite: 80, nota: "" }].slice(0, n), faltantes: [] });
    const two = await api("POST", `/jobs/${JOB}/apply`, [...authed(), [jobRow], [company()], [{ output: campos(2) }], ...snapQueue(), versionInsert("before_ai_apply"), ...patchQueue], {});
    expect(two.statusCode, two.body).toBe(200);
    expect(versionRows()).toEqual([expect.objectContaining({ kind: "before_ai_apply", createdBy: U })]);
    inserts.splice(0);
    const one = await api("POST", `/jobs/${JOB}/apply`, [...authed(), [jobRow], [company()], [{ output: campos(1) }], ...patchQueue], {});
    expect(one.statusCode, one.body).toBe(200);
    expect(versionRows()).toHaveLength(0);
  });

  test("monthly: one version for each company that changed since its last version", async () => {
    results.push(Object.assign([], { rows: [{ id: TENANT_A }, { id: "00000000-0000-4000-8000-0000000000aa" }] }), ...snapQueue(), versionInsert("monthly"), ...snapQueue(), versionInsert("monthly"));
    // db.execute answers with { rows }, which the mock hands back as the queued value
    expect(await history.monthlyVersions(new Date("2027-01-01T04:00:00Z"))).toBe(2);
    expect(versionRows().map((r) => [r.kind, r.name, r.createdBy])).toEqual([["monthly", "Mensual 2027-01", null], ["monthly", "Mensual 2027-01", null]]);
  });
});

describe("public API and MCP", () => {
  const url = `/companies/${TENANT_A}/versions`;

  test("GET lists, POST needs the write scope and saves", async () => {
    const list = await api("GET", url, [...authed(), [company()], ...cutoffQueue(), [{ id: V1, name: "A", kind: "manual", createdAt: at, by: { id: U, email: "jose@example.com" } }]]);
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json()[0]).toMatchObject({ id: V1, kind: "manual", createdBy: { id: U, email: "jose@example.com" } });
    const ro = await api("POST", url, authed(keyRow(["read"])), { name: "x" });
    expect(ro.statusCode).toBe(403);
    expect(ro.json().error.code).toBe("insufficient_scope");
    const ok = await api("POST", url, [...authed(), [company()], [{ n: 0 }], ...snapQueue(), [{ id: V2, name: "Listo", kind: "manual", createdAt: at }], [{ id: U, email: "jose@example.com" }]], { name: "Listo" });
    expect(ok.statusCode, ok.body).toBe(201);
    expect(ok.json()).toMatchObject({ id: V2, name: "Listo", kind: "manual", createdBy: { email: "jose@example.com" } });
  });

  test("diff answers in English", async () => {
    const res = await api("GET", `${url}/${V1}/diff?to=current`, [...authed(), [company()], ...cutoffQueue(), [version({ snapshot: snap({ progress: [{ itemId: NAP, status: "pending", note: null, values: {} }] }) })], ...snapQueue(snap({ progress: [{ itemId: NAP, status: "done", note: null, values: {} }] }))]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().sections[0]).toMatchObject({ sectionName: "Business and brand", items: [expect.objectContaining({ taskName: "Official contact details: name, address (if it applies), phone, email and website", kind: "status" })] });
  });

  test("restore needs write scope and an owner: an editor gets 403 owner_required in English", async () => {
    const editor = await api("POST", `${url}/${V1}/restore`, [...authed(), [company("editor")]], {});
    expect(editor.statusCode).toBe(403);
    expect(editor.json().error).toEqual({ code: "owner_required", message: "Only the owners of the company can restore a version." });
    const ro = await api("POST", `${url}/${V1}/restore`, authed(keyRow(["read"])), {});
    expect(ro.json().error.code).toBe("insufficient_scope");
    const ok = await api("POST", `${url}/${V1}/restore`, [...authed(), [company()], ...cutoffQueue(), [version({ snapshot: snap() })], [], ...snapQueue(), ...snapQueue(), versionInsert("before_restore")], {});
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toEqual({ changed: 0 });
    expect(versionRows()).toEqual([expect.objectContaining({ kind: "before_restore", createdBy: U })]);
  });

  const rpc = (queued: unknown[][], name: string, args: object) => {
    results.push(...queued);
    return app.inject({
      method: "POST",
      url: "/api/mcp",
      headers: { ...bearer, accept: "application/json, text/event-stream", "content-type": "application/json" },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    });
  };

  test("MCP: list_versions, create_version, compare_versions, what_changed", async () => {
    const list = await rpc([...authed(), [company()], ...cutoffQueue(), [{ id: V1, name: "A", kind: "manual", createdAt: at, by: { id: null, email: null } }]], "list_versions", { company_id: TENANT_A });
    expect(JSON.parse(list.json().result.content[0].text)).toEqual([expect.objectContaining({ id: V1, createdBy: null })]);
    const made = await rpc([...authed(), [company()], [{ n: 0 }], ...snapQueue(), [{ id: V2, name: "Hoy", kind: "manual", createdAt: at }], [{ id: U, email: "jose@example.com" }]], "create_version", { company_id: TENANT_A, name: "Hoy" });
    expect(JSON.parse(made.json().result.content[0].text)).toMatchObject({ id: V2, name: "Hoy" });
    const cmp = await rpc([...authed(), [company()], ...cutoffQueue(), [version({ snapshot: snap({ context: "a" }) })], ...snapQueue(snap({ context: "b" }))], "compare_versions", { company_id: TENANT_A, from_version_id: V1 });
    expect(JSON.parse(cmp.json().result.content[0].text).sections[0]).toMatchObject({ sectionId: "context", sectionName: "Business context" });
    const since = new Date(Date.now() - 5 * 86_400_000).toISOString();
    const what = await rpc([...authed(), [company()], ...cutoffQueue(free), [{ id: V1, at, actorType: "user", actorId: U, actorLabel: "jose@example.com", taskId: NAP, fieldId: `${NAP}/${NAME}`, kind: "value", oldValue: "a", newValue: "b", undoneAt: null }]], "what_changed", { company_id: TENANT_A, since });
    expect(JSON.parse(what.json().result.content[0].text)).toEqual([expect.objectContaining({ actor: { type: "user", id: U, label: "jose@example.com" }, newValue: "b" })]);
    // the plan allows 30 days and `since` is 5 days ago: `since` is the lower bound
    expect(wheres.flatMap((w) => datesIn(w)).map((d) => d.toISOString())).toContain(since);
  });
});
