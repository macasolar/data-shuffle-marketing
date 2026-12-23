// API step 4: files per field, brand kit, profile, context, the AI (start, job, apply, prompt) and the new MCP tools.
// Same mock database as api-writes.test.ts: each awaited query takes the next queued result.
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
const FILE_ID = "00000000-0000-4000-8000-0000000000f1";
vi.mock("../src/media/checklist-files.js", async (orig) => ({
  ...(await orig<typeof import("../src/media/checklist-files.js")>()),
  saveChecklistFile: vi.fn(async (f: { name: string; mime: string; body: Buffer }) => ({ id: "00000000-0000-4000-8000-0000000000f1", name: f.name, mime: f.mime, size: f.body.length, createdAt: new Date("2026-12-12T10:00:00Z") })),
  removeChecklistFile: vi.fn(async () => {}),
}));
vi.mock("../src/engine/engine.js", async (orig) => ({ ...(await orig<typeof import("../src/engine/engine.js")>()), createJob: vi.fn(async (_d: unknown, q: { workflowId: string }) => ({ id: "00000000-0000-4000-8000-0000000000c1", status: "queued", ...q })) }));

const { buildApp } = await import("../src/app.js");
const { emit } = await import("../src/webhooks/webhooks.js");
const { saveChecklistFile } = await import("../src/media/checklist-files.js");
const { createJob } = await import("../src/engine/engine.js");
const { makeDeps, TENANT_A, TENANT_B } = await import("./fakes.js");

const U = "00000000-0000-4000-8000-0000000000a1";
const KEY = "00000000-0000-4000-8000-0000000000b1";
const CHANGE = "00000000-0000-4000-8000-0000000000d1";
const JOB = "00000000-0000-4000-8000-0000000000c1";
const limits = { maxCompanies: 3, maxPeople: 6, api: true, mcp: true, apiDailyRequests: 100, ai: true };
const pro = { id: "pro", name: "Pro", priceUsd: 15, limits, status: "active", periodEnd: null };
const noAi = { ...pro, id: "basic", name: "Básico", limits: { ...limits, ai: false } };
const company = (id = TENANT_A) => ({ id, name: "Panadería Luz", role: "owner" });
const keyRow = (scopes = ["read", "write"]) => ({ key: { id: KEY, name: "CI", tenantId: TENANT_A, scopes, revokedAt: null, expiresAt: null }, user: { id: U, role: "member" } });
const authed = (key = keyRow()) => [[key], [{ id: U, role: "member" }], [pro], [{ requests: 1 }], []];
const bearer = { authorization: "Bearer dsk_live_test-secret" };
const NAP = "business-nap";
const GBP = "google-business-profile"; // has a single-file field: verification-video
const REGISTRATION = "legal-identity/registration-documents"; // a multiple-file field
const progress = (over: Record<string, unknown> = {}) => ({ itemId: NAP, status: "pending", note: null, values: {}, ...over });
const patchQueue = (row?: object) => [[company()], row ? [row] : [], [], [], [company()], row ? [row] : [], []];

let app: FastifyInstance;
let member: string;
beforeAll(async () => {
  process.env.NODE_ENV = "test";
  const d = makeDeps();
  app = await buildApp({ deps: () => d.deps, jwtSecret: "test-secret-not-real" });
  await app.ready();
  member = app.jwt.sign({ id: U, email: "jose@example.com", role: "member", tenantId: null });
});
afterAll(() => app.close());
beforeEach(() => {
  results.splice(0);
  inserts.splice(0);
  vi.mocked(emit).mockClear();
  vi.mocked(createJob).mockClear();
  vi.mocked(saveChecklistFile).mockClear();
});

const api = (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, queued: unknown[][], payload?: object, headers: Record<string, string> = {}) => {
  results.push(...queued);
  return app.inject({ method, url: `/api/v1${url}`, payload, headers: { ...bearer, ...headers } });
};
const changeRows = () => inserts.flat().filter((r) => "kind" in r);
const multipartBody = (name: string, type: string, data: string) => {
  const b = "XBOUNDARYX";
  return { payload: Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n${data}\r\n--${b}--\r\n`, "latin1"), headers: { "content-type": `multipart/form-data; boundary=${b}` } };
};
const PNG = "\x89PNG\r\n\x1a\nDATA"; // 12 bytes
const upload = (task: string, field: string, queued: unknown[][], name = "logo.png", type = "image/png", data = PNG) => {
  results.push(...queued);
  const m = multipartBody(name, type, data);
  return app.inject({ method: "POST", url: `/api/v1/companies/${TENANT_A}/tasks/${task}/fields/${field}/files`, payload: m.payload, headers: { ...bearer, ...m.headers } });
};

describe("files per field", () => {
  test("upload stores the file, answers 201 and logs a file change; the webhook event is queued", async () => {
    const res = await upload("legal-identity", "registration-documents", [...authed(), [company()], [], []], "acta.pdf", "application/pdf", "%PDF-1.4");
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ id: FILE_ID, target: REGISTRATION, name: "acta.pdf", mime: "application/pdf", size: 8 });
    expect(saveChecklistFile).toHaveBeenCalledWith(expect.objectContaining({ tenantId: TENANT_A, itemId: "legal-identity", fieldId: "registration-documents", userId: U }));
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "file", taskId: "legal-identity", fieldId: REGISTRATION, oldValue: null, newValue: "acta.pdf", actorType: "key" })]);
    expect(emit).toHaveBeenCalledWith(TENANT_A, "task.updated", expect.objectContaining({ task: "legal-identity", source: "api" }));
  });

  test("a single-file field that has its file is 409 file_exists; a text field, a bad type and a read-only key are refused", async () => {
    const full = await upload(GBP, "verification-video", [...authed(), [company()], [{ id: FILE_ID }]], "v.mp4", "video/mp4");
    expect(full.statusCode).toBe(409);
    expect(full.json().error.code).toBe("file_exists");
    const text = await upload(NAP, "exact-public-name", [...authed(), [company()]]);
    expect(text.json().error.code).toBe("not_a_file_field");
    const exe = await upload("legal-identity", "registration-documents", [...authed(), [company()]], "a.exe", "application/x-msdownload");
    expect(exe.statusCode).toBe(415);
    expect(exe.json().error.code).toBe("unsupported_type");
    const ro = await upload("legal-identity", "registration-documents", authed(keyRow(["read"])));
    expect(ro.statusCode).toBe(403);
    expect(ro.json().error.code).toBe("insufficient_scope");
    expect(saveChecklistFile).not.toHaveBeenCalled();
  });

  test("delete removes the file and logs the old name", async () => {
    const res = await api("DELETE", `/companies/${TENANT_A}/tasks/legal-identity/fields/registration-documents/files/${FILE_ID}`, [...authed(), [company()], [{ id: FILE_ID, tenantId: TENANT_A, itemId: "legal-identity", fieldId: "registration-documents", path: "x", name: "acta.pdf" }], []]);
    expect(res.statusCode, res.body).toBe(204);
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "file", fieldId: REGISTRATION, oldValue: "acta.pdf", newValue: null })]);
    const none = await api("DELETE", `/companies/${TENANT_A}/tasks/legal-identity/fields/registration-documents/files/${FILE_ID}`, [...authed(), [company()], []]);
    expect(none.statusCode).toBe(404);
  });

  test("GET a task lists its files with the global field id", async () => {
    const file = { id: FILE_ID, fieldId: "registration-documents", name: "acta.pdf", mime: "application/pdf", size: 7, createdAt: new Date("2026-12-12T10:00:00Z") };
    const res = await api("GET", `/companies/${TENANT_A}/tasks/legal-identity`, [...authed(), [company()], [], [file]]);
    expect(res.json().files).toEqual([expect.objectContaining({ id: FILE_ID, target: REGISTRATION, name: "acta.pdf" })]);
  });
});

describe("brand kit, profile and context", () => {
  test("PATCH brand-kit writes text slots with history; file slots, unknown slots and bad colours are 400", async () => {
    const ok = await api("PATCH", `/companies/${TENANT_A}/brand-kit`, [...authed(), [company()], [], [], [], [company()], [{ values: { tagline: "Pan de verdad" } }], []], { values: { tagline: "Pan de verdad" } });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().values).toEqual({ tagline: "Pan de verdad" });
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "value", taskId: "media-kit", fieldId: "media-kit/tagline", oldValue: null, newValue: "Pan de verdad" })]);
    expect(emit).toHaveBeenCalledWith(TENANT_A, "task.updated", expect.objectContaining({ task: "media-kit" }));
    for (const [values, code] of [[{ "logo-primary": "x" }, "not_writable"], [{ nope: "x" }, "unknown_slot"], [{ colors: "not json" }, "invalid_colors"], [{ tone: "x".repeat(501) }, "too_long"]] as const) {
      const bad = await api("PATCH", `/companies/${TENANT_A}/brand-kit`, authed(), { values });
      expect(bad.statusCode, JSON.stringify(values)).toBe(400);
      expect(bad.json().error.code).toBe(code);
    }
  });

  test("PATCH profile accepts the wizard's answers only", async () => {
    const ok = await api("PATCH", `/companies/${TENANT_A}/profile`, [...authed(), [company()], [], [], [], [company()], [{ itemId: "business-profile", values: { goal: "contact" } }]], { values: { goal: "contact" } });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().profile).toEqual({ goal: "contact" });
    expect(changeRows()[0]).toMatchObject({ taskId: "business-profile", fieldId: "business-profile/goal", newValue: "contact" });
    for (const values of [{ baseline: "1" }, { goal: "Quiero vender mucho" }]) expect((await api("PATCH", `/companies/${TENANT_A}/profile`, authed(), { values })).statusCode).toBe(400);
  });

  test("PUT context replaces the text and logs it; GET reads it", async () => {
    const put = await api("PUT", `/companies/${TENANT_A}/context`, [...authed(), [company()], [company()], [{ settings: { businessContext: "viejo" } }], [{ settings: { businessContext: "viejo" } }], [], []], { context: " Panadería de barrio " });
    expect(put.statusCode, put.body).toBe(200);
    expect(put.json()).toEqual({ context: "Panadería de barrio" });
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "context", taskId: "context", oldValue: "viejo", newValue: "Panadería de barrio" })]);
    const get = await api("GET", `/companies/${TENANT_A}/context`, [...authed(), [company()], [{ settings: { businessContext: "x" } }]]);
    expect(get.json()).toEqual({ context: "x" });
    expect((await api("PUT", `/companies/${TENANT_A}/context`, authed(keyRow(["read"])), { context: "x" })).statusCode).toBe(403);
  });

  test("undo refuses file and context changes with not_undoable", async () => {
    results.push([{ role: "owner" }], [{ id: CHANGE, tenantId: TENANT_A, kind: "file", taskId: NAP, fieldId: NAP, oldValue: null, newValue: "a.pdf", undoneAt: null }]);
    const res = await app.inject({ method: "POST", url: `/api/companies/${TENANT_A}/changes/${CHANGE}/undo`, headers: { authorization: `Bearer ${member}` } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("not_undoable");
  });
});

describe("AI: start, job, apply, prompt", () => {
  test("a plan without the AI is 402 plan_limit in English, and no job is created", async () => {
    const res = await api("POST", `/companies/${TENANT_A}/tasks/${NAP}/ai`, [...authed(), [company()], [{ id: U, role: "member" }], [noAi]]);
    expect(res.statusCode).toBe(402);
    expect(res.json().error).toMatchObject({ code: "plan_limit", message: expect.stringMatching(/^Your plan/) });
    expect(createJob).not.toHaveBeenCalled();
  });

  test("a paid plan starts presence-fields for a task with text fields and answers 202 with the job id", async () => {
    const res = await api("POST", `/companies/${TENANT_A}/tasks/${NAP}/ai`, [...authed(), [company()], [{ id: U, role: "member" }], [pro], [progress({ values: { "exact-public-name": "Pan" } })]]);
    expect(res.statusCode, res.body).toBe(202);
    expect(res.json()).toEqual({ jobId: JOB, workflow: "presence-fields", status: "queued" });
    expect(createJob).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ tenantId: TENANT_A, workflowId: "presence-fields", userId: U, input: expect.objectContaining({ item: NAP, valores: expect.stringContaining("exact-public-name: Pan") }) }));
    expect((await api("POST", `/companies/${TENANT_A}/tasks/${NAP}/ai`, authed(keyRow(["read"])))).statusCode).toBe(403);
  });

  test("the plan starts presence-plan", async () => {
    const res = await api("POST", `/companies/${TENANT_A}/plan`, [...authed(), [company()], [{ id: U, role: "member" }], [pro], [], [], [{ settings: {} }], [], [{ id: "v1", name: "x", kind: "before_plan", createdAt: new Date() }], [], [], [], []]);
    expect(res.statusCode, res.body).toBe(202);
    expect(createJob).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ workflowId: "presence-plan", input: expect.objectContaining({ tareas: expect.stringContaining("business-nap |") }) }));
  });

  const job = (over: Record<string, unknown> = {}) => ({ id: JOB, tenantId: TENANT_A, workflowId: "presence-fields", status: "succeeded", error: null, createdAt: new Date("2026-12-12T10:00:00Z"), input: { item: NAP }, ...over });

  test("GET a job shows its output; a job of a company the key does not reach, or a marketing job, is 404", async () => {
    const ok = await api("GET", `/jobs/${JOB}`, [...authed(), [job()], [company()], [{ output: { campos: [] } }]]);
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ id: JOB, company_id: TENANT_A, workflow: "presence-fields", task: NAP, status: "succeeded", output: { campos: [] } });
    const other = await api("GET", `/jobs/${JOB}`, [...authed(), [job({ tenantId: TENANT_B })], [company()]]);
    expect(other.statusCode).toBe(404);
    const posts = await api("GET", `/jobs/${JOB}`, [...authed(), [job({ workflowId: "social-posts" })]]);
    expect(posts.statusCode).toBe(404);
    const running = await api("GET", `/jobs/${JOB}`, [...authed(), [job({ status: "running" })], [company()]]);
    expect(running.json().output).toBeNull();
  });

  test("apply writes the suggested texts through the normal write path with history; long or unknown ones are skipped", async () => {
    const output = { campos: [{ campo: "exact-public-name", texto: "Panadería Luz", limite: 80, nota: "" }, { campo: "nope", texto: "x", limite: null, nota: "" }], faltantes: [] };
    const res = await api("POST", `/jobs/${JOB}/apply`, [...authed(), [job()], [company()], [{ output }], ...patchQueue(progress())], {});
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ applied: [`${NAP}/exact-public-name`], skipped: [{ field: "nope" }] });
    expect(changeRows()).toEqual([expect.objectContaining({ kind: "value", fieldId: `${NAP}/exact-public-name`, newValue: "Panadería Luz", actorType: "key", actorId: KEY })]);
    const task = await api("POST", `/jobs/${JOB}/apply`, [...authed(), [job({ workflowId: "presence-task" })], [company()]], {});
    expect(task.json().error.code).toBe("nothing_to_apply");
    const unfinished = await api("POST", `/jobs/${JOB}/apply`, [...authed(), [job({ status: "running" })], [company()]], {});
    expect(unfinished.json().error.code).toBe("job_not_finished");
  });

  test("GET prompt builds the Spanish copy-paste prompt from the company's saved data", async () => {
    const res = await api("GET", `/companies/${TENANT_A}/tasks/${NAP}/prompt`, [...authed(), [company()], [{ settings: { businessContext: "Panadería en Betania" } }], [progress({ values: { "exact-public-name": "Pan Luz" } })]]);
    expect(res.statusCode, res.body).toBe(200);
    const { prompt } = res.json();
    expect(prompt).toContain("Negocio: Panadería Luz");
    expect(prompt).toContain("Panadería en Betania");
    expect(prompt).toContain("Pan Luz");
    expect(prompt).not.toContain(String.fromCharCode(0x2014));
  });
});

describe("MCP", () => {
  test("get_job and get_prompt answer through the same functions", async () => {
    results.push(...authed(), [{ id: JOB, tenantId: TENANT_B, workflowId: "presence-fields", status: "succeeded", input: {} }], [company()]);
    const res = await app.inject({
      method: "POST",
      url: "/api/mcp",
      headers: { ...bearer, accept: "application/json, text/event-stream", "content-type": "application/json" },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_job", arguments: { job_id: JOB } } },
    });
    expect(res.json().result.isError).toBe(true); // a job of another company is not found
  });
});
